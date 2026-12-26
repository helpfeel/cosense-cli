import {
  isEquivalentOrigin,
  parseFileUrl,
  parseProjectUrlStrict
} from '../lib/parseUrl.ts';
import { requestJson } from '../lib/request.ts';
import { resolveProjectId } from '../lib/resolveProjectId.ts';
import { resolveCredential } from '../lib/settings.ts';

export const duplicateFilesBetweenProjectSummary =
  '別のprojectのファイルをprojectに複製して埋め込みURLを取得する';

export const duplicateFilesBetweenProjectHelp = `duplicateFilesBetweenProject - 別のprojectのファイルをprojectに複製して埋め込みURLを取得する

Usage:
  cosense duplicateFilesBetweenProject <fileUrl>... <projectUrl>

引数:
  <fileUrl>...  複製元のファイルのURL（例: https://scrapbox.io/files/5f151efbacbb17001a58f120.pdf）。query/hashは付けない。複数渡すと、渡した順に1つずつ複製する
  <projectUrl>  複製先projectのURL（例: https://scrapbox.io/example）。最後の引数に渡す。末尾に余分なpathがあるとerror。<fileUrl>と同じサーバーのprojectに限る

出力（JSON）:
  files  array  <fileUrl>ごとの結果。渡した順に並ぶ
    fileUrl       string   渡した<fileUrl>
    embedUrl      string?  複製後のファイルのURL。ページ本文への埋め込みに使う
    originalname  string?  ファイル名
    contentType   string?  ファイルのMIME type
    error         string?  複製に失敗した時だけ付く。この時embedUrlは無い

複製に失敗したファイルがあっても、残りのファイルの複製を続ける。1つでも失敗すると、出力の後にexit code 1で終わる。

複製の時点で、複製先projectに複製元のファイルのURLを書いたページがあれば、サーバーがその本文のURLを複製後のURLに書き換える。出力が返っても、この書き換えが終わっているとは限らない。複製の後に書いた本文は、書き換わるとは限らない。

このコマンドを並列に実行すると、同じページのURLの書き換え同士が競合し、書き換わらないURLが残る事がある。1回の実行に複数の<fileUrl>を渡すと、1つずつ順に複製するので、競合が起きにくい。

例:
  cosense duplicateFilesBetweenProject 'https://scrapbox.io/files/5f151efbacbb17001a58f120.pdf' 'https://scrapbox.io/example'
  cosense duplicateFilesBetweenProject 'https://scrapbox.io/files/5f151efbacbb17001a58f120.pdf' 'https://scrapbox.io/files/5f151efbacbb17001a58f121.png' 'https://scrapbox.io/example'

HTTPエラー:
  ファイルの複製で起きたHTTPエラーは、filesの各要素のerrorに入る。複製先projectの取得で起きたHTTPエラーでは、何も複製せず、JSONも出力せずに終わる
  400: ファイルが既に複製先projectに属している
  401/403: 認証・権限が無い。複製先projectのmember権限（またはprojectのService Account）と、複製元のファイルを読む権限が必要。Service Accountで複製できるのは、public projectのファイルだけ
  402: 複製先projectのファイル容量上限を超えている
  404: fileIdに対応するファイル、または複製先projectが存在しない
`;

interface ParsedArgs {
  fileUrls: string[];
  projectUrl: string;
}

const parseArgs = (args: string[]): ParsedArgs => {
  const usage =
    'Usage: cosense duplicateFilesBetweenProject <fileUrl>... <projectUrl>';
  const unknownOption = args.find(arg => arg.startsWith('--'));
  if (unknownOption !== undefined) {
    throw new Error(`Unknown option: ${unknownOption}\n${usage}`);
  }
  if (args.length < 2) {
    throw new Error(usage);
  }
  return {
    fileUrls: args.slice(0, -1),
    projectUrl: args.at(-1) as string
  };
};

interface DuplicateResponse {
  success?: unknown;
  embedUrl?: unknown;
  originalname?: string;
  contentType?: string;
}

interface DuplicateResult {
  fileUrl: string;
  embedUrl?: string;
  originalname?: string;
  contentType?: string;
  error?: string;
}

export const duplicateFilesBetweenProject = async (
  args: string[]
): Promise<void> => {
  const { fileUrls, projectUrl } = parseArgs(args);
  const { origin, projectName } = parseProjectUrlStrict(projectUrl);
  // 1つ目を複製した後に引数の誤りで止まらないよう、requestの前に全ての<fileUrl>を確かめる
  const sources = fileUrls.map(fileUrl => {
    const { origin: fileOrigin, fileId } = parseFileUrl(fileUrl);
    if (!isEquivalentOrigin(fileOrigin, origin)) {
      throw new Error(
        `<fileUrl> and <projectUrl> must be on the same server: ${fileOrigin} (file URL) vs ${origin} (project URL).`
      );
    }
    return { fileUrl, fileId };
  });
  const credential = resolveCredential(origin, projectName);
  if (!credential) {
    throw new Error(
      `No credential found for ${origin}/${projectName}. Run \`cosense login ${origin}/${projectName}\` to authenticate.`
    );
  }

  const projectId = await resolveProjectId(origin, projectName);
  const files: DuplicateResult[] = [];
  // 並列にrequestすると、サーバーが行うページのURLの書き換え同士が競合するので、1つずつ順に送る
  for (const { fileUrl, fileId } of sources) {
    try {
      const data = (await requestJson(
        `${origin}/api/gcs/${projectId}/${fileId}/duplicate-between-projects`,
        { credential, method: 'POST' }
      )) as DuplicateResponse;
      if (
        data?.success !== true ||
        typeof data.embedUrl !== 'string' ||
        data.embedUrl === ''
      ) {
        throw new Error(
          `unexpected duplicate response: ${JSON.stringify(data)}`
        );
      }
      files.push({
        fileUrl,
        embedUrl: data.embedUrl,
        originalname: data.originalname,
        contentType: data.contentType?.trim() || undefined
      });
    } catch (err) {
      files.push({
        fileUrl,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }

  process.stdout.write(`${JSON.stringify({ files }, null, 2)}\n`);
  const failed = files.filter(file => file.error !== undefined).length;
  if (failed > 0) {
    // throwすると呼び出し元がprocess.exitで終わらせ、pipeに書き切る前のJSONが切れる事がある
    process.stderr.write(
      `${failed} of ${files.length} files failed to duplicate. See "error" in the output.\n`
    );
    process.exitCode = 1;
  }
};
