import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { contentTypeForFile } from '../lib/mimeTypes.ts';
import { parseProjectUrlStrict } from '../lib/parseUrl.ts';
import {
  getBaseDpi,
  insertPngPixelRatio,
  parsePngPixelRatio
} from '../lib/pngPixelRatio.ts';
import { requestJson } from '../lib/request.ts';
import { resolveProjectId } from '../lib/resolveProjectId.ts';
import { resolveCredential } from '../lib/settings.ts';

export const uploadFileSummary =
  'ファイルをprojectにアップロードして埋め込みURLを取得する';

export const uploadFileHelp = `uploadFile - ファイルをprojectにアップロードして埋め込みURLを取得する

Usage:
  cosense uploadFile <projectUrl> <filePath> [--content-type <type>] [--pixel-ratio <n>]

引数:
  <projectUrl>  アップロード先projectのURL（例: https://scrapbox.io/example）。末尾に余分なpathがあるとerror
  <filePath>    アップロードするローカルファイルのパス

オプション:
  --content-type <type>  ファイルのMIME type
  --pixel-ratio <n>      PNGの表示倍率（1〜8）。Cosenseは画像を1/nの大きさで表示する。PNG以外に指定するとerror
                         指定すると、PNGに解像度の情報（pHYsチャンク）を書き込んだ物をアップロードする
                         省略すると、PNGが持つ解像度の情報から求める。このCLIを動かすOSがmacOSなら72dpi、他のOSなら96dpiを1倍とする
                         解像度の情報が無い時と、求めた値が8を超える時は設定しない
                         アップロード済みのPNGの表示倍率を変える時は、違う倍率を指定してアップロードし直す。別のファイルとしてアップロードされる

出力（JSON）:
  embedUrl      string   ページ本文への埋め込みに使うファイルURL
  originalname  string   アップロードしたファイル名
  contentType   string?  ファイルのMIME type
  size          number   アップロードしたファイルのbyte数
  pixelRatio    number?  このアップロードで設定した表示倍率。設定しなかった時は出力されない
                         アップロードする内容と同じファイルが同じprojectにアップロード済みだった時は、そのファイルのembedUrlを返し、pixelRatioは出力されない
                         --pixel-ratio を指定した時は、解像度の情報を書き込んだ後の内容で比べる

例:
  cosense uploadFile 'https://scrapbox.io/example' ./photo.png
  cosense uploadFile 'https://scrapbox.io/example' ./screenshot.png --pixel-ratio 2
  cosense uploadFile 'https://scrapbox.io/example' ./data.bin --content-type application/x-foo

HTTPエラー:
  401/403: 認証・権限が無い。projectのmember権限（またはprojectのService Account）が必要
  402: projectのファイル容量上限を超えている
`;

interface ParsedArgs {
  projectUrl: string;
  filePath: string;
  contentType?: string;
  pixelRatio?: number;
}

// serverが保存する倍率の範囲。範囲外の値はerrorにならず、倍率が付かないまま保存される
const MIN_PIXEL_RATIO = 1;
const MAX_PIXEL_RATIO = 8;

const parseArgs = (args: string[]): ParsedArgs => {
  const usage =
    'Usage: cosense uploadFile <projectUrl> <filePath> [--content-type <type>] [--pixel-ratio <n>]';
  let contentType: string | undefined;
  let pixelRatio: number | undefined;
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === '--content-type') {
      if (contentType !== undefined) {
        throw new Error(`--content-type specified multiple times\n${usage}`);
      }
      const value = args[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`--content-type requires a value\n${usage}`);
      }
      contentType = value;
      i += 1;
    } else if (arg === '--pixel-ratio') {
      if (pixelRatio !== undefined) {
        throw new Error(`--pixel-ratio specified multiple times\n${usage}`);
      }
      const value = args[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`--pixel-ratio requires a value\n${usage}`);
      }
      const parsed = /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
      if (!(parsed >= MIN_PIXEL_RATIO && parsed <= MAX_PIXEL_RATIO)) {
        throw new Error(
          `--pixel-ratio must be a number between ${MIN_PIXEL_RATIO} and ${MAX_PIXEL_RATIO}: ${value}\n${usage}`
        );
      }
      pixelRatio = parsed;
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}\n${usage}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 2) {
    throw new Error(usage);
  }
  return {
    projectUrl: positional[0] as string,
    filePath: positional[1] as string,
    contentType,
    pixelRatio
  };
};

// request.tsのHttpErrorは401/403でcosense loginか権限の確認を案内するが、GCSのsigned URLへの
// PUT失敗にはどちらも誤誘導なので専用のエラーメッセージを組み立てる
const uploadToSignedUrl = async (
  url: string,
  body: Uint8Array,
  contentType: string | undefined
): Promise<void> => {
  const res = await fetch(url, {
    method: 'PUT',
    headers: contentType ? { 'Content-Type': contentType } : {},
    body
  });
  if (res.ok) {
    await res.body?.cancel();
    return;
  }
  const text = await res.text().catch(() => '');
  let message = `Upload to signed URL failed: HTTP ${res.status} ${res.statusText}\n${text.slice(0, 500)}`;
  if (res.status === 403) {
    message += '\n\nしばらく待ってから再実行すると成功する事がある';
  }
  throw new Error(message);
};

interface UploadRequestResponse {
  embedUrl?: string;
  originalname?: string;
  contentType?: string;
  signedUrl?: string;
  fileId?: string;
}

interface VerifyResponse {
  embedUrl?: string;
  originalname?: string;
}

export const uploadFile = async (args: string[]): Promise<void> => {
  const {
    projectUrl,
    filePath,
    contentType: contentTypeArg,
    pixelRatio: pixelRatioArg
  } = parseArgs(args);
  const { origin, projectName } = parseProjectUrlStrict(projectUrl);
  const credential = resolveCredential(origin, projectName);
  if (!credential) {
    throw new Error(
      `No credential found for ${origin}/${projectName}. Run \`cosense login ${origin}/${projectName}\` to authenticate.`
    );
  }

  const fileStat = await stat(filePath).catch(() => null);
  if (!fileStat?.isFile()) {
    throw new Error(`<filePath> is not a file: ${filePath}`);
  }

  const contentType = contentTypeArg ?? contentTypeForFile(filePath);
  // serverが倍率を保存するのはimage/pngだけで、他のcontent typeではerrorにならず無視される
  const isPng = contentType === 'image/png';
  if (pixelRatioArg !== undefined && !isPng) {
    throw new Error(
      `--pixel-ratio is only supported for PNG files: ${filePath} (${contentType ?? 'unknown content type'})`
    );
  }

  let body: Uint8Array = await readFile(filePath);
  let pixelRatio: number | undefined;
  if (pixelRatioArg !== undefined) {
    try {
      // verifyに倍率を送るだけでは足りない。serverはサムネイルの大きさの上限を、ファイルのpHYsから決める
      body = insertPngPixelRatio(body, pixelRatioArg, getBaseDpi());
    } catch {
      throw new Error(`<filePath> is not a valid PNG file: ${filePath}`);
    }
    pixelRatio = pixelRatioArg;
  } else if (isPng) {
    const parsed = parsePngPixelRatio(body, getBaseDpi());
    if (parsed !== null && parsed <= MAX_PIXEL_RATIO) {
      pixelRatio = parsed;
    }
  }
  const md5 = createHash('md5').update(body).digest('hex');
  const name = basename(filePath);

  const projectId = await resolveProjectId(origin, projectName);

  const uploadRequest = (await requestJson(
    `${origin}/api/gcs/${projectId}/upload-request`,
    {
      credential,
      method: 'POST',
      body: { md5, size: body.length, contentType, name }
    }
  )) as UploadRequestResponse;

  let embedUrl: string | undefined;
  let originalname: string | undefined;
  let resultContentType = contentType;
  let resultPixelRatio: number | undefined;
  if (uploadRequest.embedUrl) {
    // 同一ファイルがアップロード済みの場合、serverはupload-requestで即embedUrlを返す。
    // embedUrlが配信するのは保存済みファイルなので、ローカル推定の型は当てにならない
    embedUrl = uploadRequest.embedUrl;
    originalname = uploadRequest.originalname ?? name;
    resultContentType = uploadRequest.contentType?.trim() || undefined;
  } else {
    const { signedUrl, fileId } = uploadRequest;
    if (!signedUrl || !fileId) {
      throw new Error(
        `Unexpected upload-request response: ${JSON.stringify(uploadRequest)}`
      );
    }
    await uploadToSignedUrl(signedUrl, body, contentType);
    const verify = (await requestJson(`${origin}/api/gcs/${projectId}/verify`, {
      credential,
      method: 'POST',
      body: { md5, fileId, pixelRatio }
    })) as VerifyResponse;
    embedUrl = verify.embedUrl;
    originalname = verify.originalname ?? name;
    resultPixelRatio = pixelRatio;
  }
  if (!embedUrl) {
    throw new Error('Unexpected response: embedUrl is missing.');
  }

  const result = {
    embedUrl,
    originalname,
    contentType: resultContentType,
    size: body.length,
    pixelRatio: resultPixelRatio
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};
