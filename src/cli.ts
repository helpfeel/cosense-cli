#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  browsePage,
  browsePageHelp,
  browsePageSummary
} from './commands/browsePage.ts';
import {
  browsePageChanges,
  browsePageChangesHelp,
  browsePageChangesSummary
} from './commands/browsePageChanges.ts';
import {
  browseRelatedPages,
  browseRelatedPagesHelp,
  browseRelatedPagesSummary
} from './commands/browseRelatedPages.ts';
import {
  deleteFile,
  deleteFileHelp,
  deleteFileSummary
} from './commands/deleteFile.ts';
import {
  downloadCodeBlock,
  downloadCodeBlockHelp,
  downloadCodeBlockSummary
} from './commands/downloadCodeBlock.ts';
import {
  downloadFile,
  downloadFileHelp,
  downloadFileSummary
} from './commands/downloadFile.ts';
import {
  downloadTable,
  downloadTableHelp,
  downloadTableSummary
} from './commands/downloadTable.ts';
import {
  list1hopLinks,
  list1hopLinksHelp,
  list1hopLinksSummary
} from './commands/list1hopLinks.ts';
import {
  list2hopLinks,
  list2hopLinksHelp,
  list2hopLinksSummary
} from './commands/list2hopLinks.ts';
import {
  listPages,
  listPagesHelp,
  listPagesSummary
} from './commands/listPages.ts';
import {
  listPageSnapshots,
  listPageSnapshotsHelp,
  listPageSnapshotsSummary
} from './commands/listPageSnapshots.ts';
import {
  listProjects,
  listProjectsHelp,
  listProjectsSummary
} from './commands/listProjects.ts';
import { login, loginHelp, loginSummary } from './commands/login.ts';
import {
  previewDelete,
  previewDeleteHelp,
  previewDeleteSummary
} from './commands/previewDelete.ts';
import {
  previewEdit,
  previewEditHelp,
  previewEditSummary
} from './commands/previewEdit.ts';
import {
  readFileInfo,
  readFileInfoHelp,
  readFileInfoSummary
} from './commands/readFileInfo.ts';
import {
  readPage,
  readPageHelp,
  readPageSummary
} from './commands/readPage.ts';
import {
  readPageSnapshot,
  readPageSnapshotHelp,
  readPageSnapshotSummary
} from './commands/readPageSnapshot.ts';
import {
  readProjectMembers,
  readProjectMembersHelp,
  readProjectMembersSummary
} from './commands/readProjectMembers.ts';
import {
  replaceLinks,
  replaceLinksHelp,
  replaceLinksSummary
} from './commands/replaceLinks.ts';
import {
  submitEdit,
  submitEditHelp,
  submitEditSummary
} from './commands/submitEdit.ts';
import {
  uploadFile,
  uploadFileHelp,
  uploadFileSummary
} from './commands/uploadFile.ts';
import {
  duplicateFilesBetweenProject,
  duplicateFilesBetweenProjectHelp,
  duplicateFilesBetweenProjectSummary
} from './commands/duplicateFilesBetweenProject.ts';
import {
  search1hopLinks,
  search1hopLinksHelp,
  search1hopLinksSummary
} from './commands/search1hopLinks.ts';
import {
  search2hopLinks,
  search2hopLinksHelp,
  search2hopLinksSummary
} from './commands/search2hopLinks.ts';
import {
  searchFullText,
  searchFullTextHelp,
  searchFullTextSummary
} from './commands/searchFullText.ts';
import {
  searchVector,
  searchVectorHelp,
  searchVectorSummary
} from './commands/searchVector.ts';
import { whoami, whoamiHelp, whoamiSummary } from './commands/whoami.ts';
import { resolveUpdateNotice } from './lib/updateNotice.ts';

interface CommandSpec {
  handler: (args: string[]) => Promise<void>;
  summary: string;
  help: string;
  // handlerが、引数の -- より後ろを位置引数として読むコマンド
  acceptsSeparator?: boolean;
}

const packageJsonPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'package.json'
);
const { name, version, homepage } = JSON.parse(
  readFileSync(packageJsonPath, 'utf8')
) as {
  name: string;
  version: string;
  homepage: string;
};

const commands: Record<string, CommandSpec> = {
  login: { handler: login, summary: loginSummary, help: loginHelp },
  whoami: { handler: whoami, summary: whoamiSummary, help: whoamiHelp },
  listProjects: {
    handler: listProjects,
    summary: listProjectsSummary,
    help: listProjectsHelp
  },
  browsePage: {
    handler: browsePage,
    summary: browsePageSummary,
    help: browsePageHelp
  },
  browsePageChanges: {
    handler: browsePageChanges,
    summary: browsePageChangesSummary,
    help: browsePageChangesHelp
  },
  browseRelatedPages: {
    handler: browseRelatedPages,
    summary: browseRelatedPagesSummary,
    help: browseRelatedPagesHelp
  },
  readPage: { handler: readPage, summary: readPageSummary, help: readPageHelp },
  readPageSnapshot: {
    handler: readPageSnapshot,
    summary: readPageSnapshotSummary,
    help: readPageSnapshotHelp
  },
  downloadCodeBlock: {
    handler: downloadCodeBlock,
    summary: downloadCodeBlockSummary,
    help: downloadCodeBlockHelp
  },
  downloadTable: {
    handler: downloadTable,
    summary: downloadTableSummary,
    help: downloadTableHelp
  },
  readFileInfo: {
    handler: readFileInfo,
    summary: readFileInfoSummary,
    help: readFileInfoHelp
  },
  downloadFile: {
    handler: downloadFile,
    summary: downloadFileSummary,
    help: downloadFileHelp
  },
  uploadFile: {
    handler: uploadFile,
    summary: uploadFileSummary,
    help: uploadFileHelp
  },
  duplicateFilesBetweenProject: {
    handler: duplicateFilesBetweenProject,
    summary: duplicateFilesBetweenProjectSummary,
    help: duplicateFilesBetweenProjectHelp
  },
  deleteFile: {
    handler: deleteFile,
    summary: deleteFileSummary,
    help: deleteFileHelp
  },
  readProjectMembers: {
    handler: readProjectMembers,
    summary: readProjectMembersSummary,
    help: readProjectMembersHelp
  },
  listPages: {
    handler: listPages,
    summary: listPagesSummary,
    help: listPagesHelp
  },
  listPageSnapshots: {
    handler: listPageSnapshots,
    summary: listPageSnapshotsSummary,
    help: listPageSnapshotsHelp
  },
  list1hopLinks: {
    handler: list1hopLinks,
    summary: list1hopLinksSummary,
    help: list1hopLinksHelp
  },
  list2hopLinks: {
    handler: list2hopLinks,
    summary: list2hopLinksSummary,
    help: list2hopLinksHelp
  },
  searchVector: {
    handler: searchVector,
    summary: searchVectorSummary,
    help: searchVectorHelp
  },
  searchFullText: {
    handler: searchFullText,
    summary: searchFullTextSummary,
    help: searchFullTextHelp,
    acceptsSeparator: true
  },
  search1hopLinks: {
    handler: search1hopLinks,
    summary: search1hopLinksSummary,
    help: search1hopLinksHelp,
    acceptsSeparator: true
  },
  search2hopLinks: {
    handler: search2hopLinks,
    summary: search2hopLinksSummary,
    help: search2hopLinksHelp,
    acceptsSeparator: true
  },
  previewEdit: {
    handler: previewEdit,
    summary: previewEditSummary,
    help: previewEditHelp
  },
  previewDelete: {
    handler: previewDelete,
    summary: previewDeleteSummary,
    help: previewDeleteHelp
  },
  submitEdit: {
    handler: submitEdit,
    summary: submitEditSummary,
    help: submitEditHelp
  },
  replaceLinks: {
    handler: replaceLinks,
    summary: replaceLinksSummary,
    help: replaceLinksHelp
  }
};

// CLIだけを渡されたAIは、Skillがある事を知らない。どのhelpから読み始めても届くよう、全てのhelpに同じ文を置く
const SKILL_GUIDANCE = `このCLIを使う前に、Agent Skill「cosense」を読み込む。Skillが無ければ、 ${homepage} からインストールする`;

const VERSION_LINE = `cosense v${version}`;

// 1行目の「コマンド名 - 概要」の下に、空行で挟んで差し込む
const withGuidance = (help: string, notice: string | undefined): string => {
  const [title, ...rest] = help.split('\n');
  const body = rest[0] === '' ? rest.slice(1) : rest;
  return [
    title,
    '',
    VERSION_LINE,
    ...(notice ? [notice] : []),
    SKILL_GUIDANCE,
    '',
    ...body
  ].join('\n');
};

const renderTopLevelHelp = (notice: string | undefined): string => {
  const nameWidth = Math.max(...Object.keys(commands).map(n => n.length));
  const lines = [
    `${VERSION_LINE} - Cosenseのページを読み・調べ・編集するAgent Skillのハーネス`,
    '',
    ...(notice ? [notice] : []),
    SKILL_GUIDANCE,
    '',
    'Usage:',
    '  cosense <command> [args...]',
    '  cosense <command> --help    個別コマンドの詳細を表示',
    '  cosense --help              このヘルプを表示',
    '  cosense --version           バージョンを表示',
    '',
    'Commands:'
  ];
  for (const [name, { summary }] of Object.entries(commands)) {
    lines.push(`  ${name.padEnd(nameWidth)}  ${summary}`);
  }
  return lines.join('\n');
};

const [, , command, ...rest] = process.argv;

if (command === '--help') {
  const notice = await resolveUpdateNotice({ name, version, homepage });
  process.stdout.write(`${renderTopLevelHelp(notice)}\n`);
  process.exit(0);
}

if (command === '--version') {
  process.stdout.write(`${VERSION_LINE}\n`);
  process.exit(0);
}

// cosense constructorやcosense __proto__はObject.prototypeのpropertyを引いてしまう
const spec =
  command && Object.hasOwn(commands, command) ? commands[command] : undefined;
if (!spec) {
  process.stderr.write(
    `invalid command${command ? `: ${command}` : ''}\n` +
      'See `cosense --help` for usage.\n'
  );
  process.exit(2);
}

// acceptsSeparatorのコマンドでは、-- より後ろの --help はhandlerに渡す引数である
const separatorIndex = spec.acceptsSeparator ? rest.indexOf('--') : -1;
const helpArgs = separatorIndex === -1 ? rest : rest.slice(0, separatorIndex);
if (helpArgs.includes('--help')) {
  const notice = await resolveUpdateNotice({ name, version, homepage });
  process.stdout.write(`${withGuidance(spec.help, notice)}\n`);
  process.exit(0);
}

try {
  await spec.handler(rest);
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
}
