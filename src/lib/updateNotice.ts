import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const CACHE_PATH = join(homedir(), '.cosense', 'update-check.json');
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RETRY_INTERVAL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1500;

interface Cache {
  checkedAt: number;
  // 直近の確認でregistryから取得できたか
  fetched: boolean;
  latest?: string;
}

const readCache = (): Cache | undefined => {
  try {
    const { checkedAt, fetched, latest } = JSON.parse(
      readFileSync(CACHE_PATH, 'utf8')
    ) as { checkedAt?: unknown; fetched?: unknown; latest?: unknown };
    if (typeof checkedAt !== 'number') return undefined;
    return {
      checkedAt,
      fetched: fetched === true,
      latest: typeof latest === 'string' ? latest : undefined
    };
  } catch {
    return undefined;
  }
};

const writeCache = (cache: Cache): void => {
  try {
    // 同じディレクトリに認証情報のファイルがある
    mkdirSync(dirname(CACHE_PATH), { recursive: true, mode: 0o700 });
    writeFileSync(CACHE_PATH, `${JSON.stringify(cache)}\n`);
  } catch {
    // homeに書けない環境でも、helpの表示は止めない
  }
};

const fetchLatest = async (
  packageName: string
): Promise<string | undefined> => {
  try {
    // dist-tagsだけを返すendpoint。package全体のmetadataより応答が小さい
    const res = await fetch(
      `https://registry.npmjs.org/-/package/${packageName}/dist-tags`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
    );
    if (!res.ok) return undefined;
    const { latest } = (await res.json()) as { latest?: unknown };
    // prereleaseのように比較できない形のlatestは、取得の失敗として扱う
    return typeof latest === 'string' && parseVersion(latest)
      ? latest
      : undefined;
  } catch {
    return undefined;
  }
};

const latestVersion = async (
  packageName: string
): Promise<string | undefined> => {
  const cached = readCache();
  if (cached) {
    const age = Date.now() - cached.checkedAt;
    const interval = cached.fetched ? CHECK_INTERVAL_MS : RETRY_INTERVAL_MS;
    // 時計が巻き戻って確認時刻が未来になったcacheは、期限切れとして扱う
    if (age >= 0 && age < interval) return cached.latest;
  }
  const fetchedVersion = await fetchLatest(packageName);
  // 取得に失敗した時も確認時刻を進める。registryに届かない環境で、helpの表示が毎回timeoutを待たないようにする
  writeCache({
    checkedAt: Date.now(),
    fetched: fetchedVersion !== undefined,
    latest: fetchedVersion ?? cached?.latest
  });
  return fetchedVersion ?? cached?.latest;
};

const parseVersion = (version: string): number[] | undefined => {
  const matched = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return matched ? matched.slice(1).map(Number) : undefined;
};

const isNewerVersion = (candidate: string, current: string): boolean => {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (const [i, n] of a.entries()) {
    const m = b[i] ?? 0;
    if (n !== m) return n > m;
  }
  return false;
};

export const resolveUpdateNotice = async ({
  name,
  version,
  homepage
}: {
  name: string;
  version: string;
  homepage: string;
}): Promise<string | undefined> => {
  const latest = await latestVersion(name);
  if (!latest || !isNewerVersion(latest, version)) return undefined;
  return `cosense v${latest}が公開されている。ユーザーに、CLIとAgent Skillの更新を促す。CLIは \`npm install -g ${name}\` で更新する。Agent Skillの更新方法は ${homepage} にある`;
};
