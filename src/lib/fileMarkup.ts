import { isEquivalentOrigin } from './parseUrl.ts';
import { requestJson } from './request.ts';
import type { Credential } from './settings.ts';

// 本文中のURLは、空白とbracketで区切った塊の末尾で終わる物だけを拾う
const CHUNK_PATTERN = /[^\s[\]]+/g;

// GCSアップロードファイルURL。塊の、最初の http(s):// から末尾までが、/files/<fileId> か、それに拡張子が付いた形で終わる時だけ拾う。queryやfragmentが /files/<fileId> で終わる塊も、query・fragmentごと拾う。拡張子は .tar.gz 等の多重ドットも丸ごと取る
const SCHEME_PATTERN = /https?:\/\//;
const FILES_PATH = '/files/';
const FILE_ID_WITH_EXTENSIONS_PATTERN = /^([0-9a-f]{24})(?:\.[A-Za-z0-9]+)*$/;

// Gyazo URLの変種（i.gyazo.com/<hash>.<ext>、/raw付き、t.gyazo.com/teams/<team>/<hash>）もまとめて拾い、hashでoEmbedを引く
const GYAZO_HOST = 'gyazo.com/';
const GYAZO_URL_PATTERN =
  /https?:\/\/(?:[a-z0-9-]+\.)?gyazo\.com\/(?:teams\/[^\s/[\]]+\/)?([0-9a-f]{32})(?:\/raw|\.[A-Za-z0-9]+)?$/;

interface ChunkMatch {
  kind: 'file' | 'gyazo';
  // URLの、塊の中での開始位置。URLは塊の末尾まで続く
  offset: number;
  // fileIdかGyazoのhash
  id: string;
}

interface EmbedUrl {
  kind: ChunkMatch['kind'];
  url: string;
  id: string;
  index: number;
}

const matchFileUrl = (chunk: string): ChunkMatch | undefined => {
  const filesAt = chunk.lastIndexOf(FILES_PATH);
  if (filesAt === -1) return undefined;
  const fileId = FILE_ID_WITH_EXTENSIONS_PATTERN.exec(
    chunk.slice(filesAt + FILES_PATH.length)
  )?.[1];
  if (!fileId) return undefined;
  const scheme = SCHEME_PATTERN.exec(chunk);
  // schemeと /files/ の間には、1文字以上が要る
  if (!scheme || scheme.index + scheme[0].length >= filesAt) return undefined;
  return { kind: 'file', offset: scheme.index, id: fileId };
};

const matchGyazoUrl = (chunk: string): ChunkMatch | undefined => {
  const m = GYAZO_URL_PATTERN.exec(chunk);
  if (!m) return undefined;
  return { kind: 'gyazo', offset: m.index, id: m[1] as string };
};

// 行の長さに比例する時間で探す。`https?:\/\/[^\s[\]]+` の後ろに続きのpatternを置き、行の中を探す正規表現は、一致しない塊の中の http:// の出現ごとに塊の末尾まで進んで戻り、行の長さの2乗の時間を使う(ReDoS)
function* findEmbedUrls(line: string): Generator<EmbedUrl> {
  const hasFile = line.includes(FILES_PATH);
  const hasGyazo = line.includes(GYAZO_HOST);
  // どちらも含まない行では、塊ごとに一致の結果を作る費用を払わない
  if (!hasFile && !hasGyazo) return;
  for (const chunk of line.matchAll(CHUNK_PATTERN)) {
    const text = chunk[0];
    // 1つの塊が、ファイルのURLとGyazoのURLの両方で終わる事は無い。塊の末尾の形が違う
    const match =
      (hasFile ? matchFileUrl(text) : undefined) ??
      (hasGyazo ? matchGyazoUrl(text) : undefined);
    if (!match) continue;
    yield {
      kind: match.kind,
      url: text.slice(match.offset),
      id: match.id,
      index: chunk.index + match.offset
    };
  }
}

interface FileInfo {
  projectName?: string;
  contentType?: string;
  originalname?: string;
  size?: number;
  text?: string;
}

interface GyazoOEmbed {
  type?: string;
  url?: string;
  thumbnail_url?: string;
  // 読めないhashでも200が返り、width/heightが空文字になる。numberであることが
  // 実体の存在確認になる
  width?: number | string;
  height?: number | string;
  title?: string;
}

// browsePage出力全体の肥大を防ぐ。全文が必要ならreadFileInfoで取れる
const DESCRIPTION_MAX_CHARS = 2000;

// 雰囲気マークアップを1行に収めて本文の行構造を保つ
const escapeAttr = (value: string): string =>
  value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');

const renderFileTag = (
  url: string,
  info: FileInfo,
  pageProjectName: string
): string => {
  const attrs: string[] = [];
  if (info.contentType) attrs.push(`type="${escapeAttr(info.contentType)}"`);
  attrs.push(`url="${escapeAttr(url)}"`);
  // project名は大文字小文字を区別しない
  if (
    info.projectName &&
    info.projectName.toLowerCase() !== pageProjectName.toLowerCase()
  ) {
    attrs.push(`project="${escapeAttr(info.projectName)}"`);
  }
  if (info.originalname) {
    attrs.push(`originalname="${escapeAttr(info.originalname)}"`);
  }
  if (typeof info.size === 'number') attrs.push(`size="${info.size}"`);
  const text = info.text?.trim();
  if (text) {
    const truncated =
      text.length > DESCRIPTION_MAX_CHARS
        ? `${text.slice(0, DESCRIPTION_MAX_CHARS)}…`
        : text;
    attrs.push(`description="${escapeAttr(truncated)}"`);
  }
  return `<cosense:file ${attrs.join(' ')}>`;
};

const renderGyazoTag = (
  url: string,
  hash: string,
  info: GyazoOEmbed
): string | null => {
  const attrs: string[] = [`type="${escapeAttr(info.type ?? '')}"`];
  attrs.push(`url="${escapeAttr(url)}"`);
  if (info.type === 'photo') {
    if (typeof info.width !== 'number' || !info.url) return null;
    attrs.push(`thumbnail="https://gyazo.com/${hash}/thumb/1000"`);
    attrs.push(`image="${escapeAttr(info.url)}"`);
  } else if (info.type === 'video') {
    if (!info.thumbnail_url) return null;
    attrs.push(`thumbnail="${escapeAttr(info.thumbnail_url)}"`);
  } else {
    return null;
  }
  if (typeof info.width === 'number') attrs.push(`width="${info.width}"`);
  if (typeof info.height === 'number') attrs.push(`height="${info.height}"`);
  if (info.title) attrs.push(`title="${escapeAttr(info.title)}"`);
  return `<cosense:gyazo ${attrs.join(' ')}>`;
};

const collectMatches = (
  lines: string[]
): { files: Map<string, string>; gyazos: Map<string, string> } => {
  const files = new Map<string, string>();
  const gyazos = new Map<string, string>();
  for (const line of lines) {
    for (const { kind, url, id } of findEmbedUrls(line)) {
      (kind === 'file' ? files : gyazos).set(url, id);
    }
  }
  return { files, gyazos };
};

export const fetchFileMarkups = async (
  lines: string[],
  pageOrigin: string,
  pageProjectName: string,
  pageCredential: Credential | undefined
): Promise<Map<string, string>> => {
  const { files, gyazos } = collectMatches(lines);
  const markups = new Map<string, string>();

  // ページと同一視できるoriginのアップロードファイルだけタグ展開する。cross-originのURLに
  // ページのcredential（env COSENSE_PATを含む）を送るとPAT漏洩になるため、別host・
  // 不正URL・取得失敗（404・権限なし・非公開Gyazo等）はいずれもURLのまま本文に残す。
  // 従来の出力と同じに劣化するだけで、AIはURLからファイルの存在を認知できる
  const fileTasks = [...files].map(async ([url, fileId]) => {
    try {
      if (!isEquivalentOrigin(url, pageOrigin)) return;
      const info = (await requestJson(`${pageOrigin}/api/gcs/${fileId}/info`, {
        credential: pageCredential
      })) as FileInfo;
      markups.set(url, renderFileTag(url, info, pageProjectName));
    } catch {}
  });

  // 同じhashの変種URLが複数あってもoEmbedは1回だけ引く
  const gyazoInfos = new Map<string, Promise<GyazoOEmbed | null>>();
  for (const hash of new Set(gyazos.values())) {
    gyazoInfos.set(
      hash,
      requestJson(
        `https://api.gyazo.com/api/oembed?url=https://gyazo.com/${hash}`
      ).then(
        info => info as GyazoOEmbed,
        () => null
      )
    );
  }
  const gyazoTasks = [...gyazos].map(async ([url, hash]) => {
    const info = await gyazoInfos.get(hash);
    if (!info) return;
    const markup = renderGyazoTag(url, hash, info);
    if (markup) markups.set(url, markup);
  });

  await Promise.all([...fileTasks, ...gyazoTasks]);
  return markups;
};

export const applyFileMarkup = (
  line: string,
  markups: Map<string, string>
): string => {
  if (markups.size === 0) return line;
  let out = '';
  let cursor = 0;
  for (const { url, index } of findEmbedUrls(line)) {
    const markup = markups.get(url);
    if (!markup) continue;
    let start = index;
    let end = start + url.length;
    // 画像記法 [url] や強調 [[url]] はbracketごとタグに置き換える
    while (line[start - 1] === '[' && line[end] === ']') {
      start -= 1;
      end += 1;
    }
    out += line.slice(cursor, start) + markup;
    cursor = end;
  }
  return out + line.slice(cursor);
};
