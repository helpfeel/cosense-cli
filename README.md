# @helpfeel/cosense-cli

Cosenseのページを読み・調べ・編集するAgent Skillとそのハーネス

## Install Agent Skill

### for Claude Code

Claude Codeを起動し、インストールコマンドを実行する

```
/plugin marketplace add helpfeel/cosense-cli
```

```
/plugin install cosense-cli@cosense-cli
```

Claude CodeはSkillの自動更新が設定可能です。 `/plugins` からMarketplaceを選択し、有効化してください。

手動で更新する時は、ターミナルで次のコマンドを実行します。

```
claude plugin marketplace update cosense-cli
claude plugin update cosense-cli@cosense-cli
```

更新は、Claude Codeを起動し直すと反映されます。

### for Codex

Codexに入らず、ターミナルでインストールコマンドを実行する

```
npx skills install helpfeel/cosense-cli --agent codex
```

CodexはSkillの自動更新ができません。手動更新してください。

```
npx skills update cosense
```

## Install CLI

SkillはこのCLIをハーネスとして使います。Skillの実行に必要です

```bash
npm install -g @helpfeel/cosense-cli
cosense --help
```

CLIはhelpを表示する時に、npmに新しいversionが公開されていないか確認し、公開されていればhelpの中で知らせます。確認できた結果は1日使い回します。更新する時は、もう一度 `npm install -g @helpfeel/cosense-cli` を実行します。

## 開発

- install [direnv](https://direnv.net/)
- run `npm install`
- install [Codex CLI](https://github.com/openai/codex) and run `codex login`
- run `claude` or `codex`

Claude Codeでこのディレクトリをtrustすると、開発フローで使うpluginが `.claude/settings.json` によりインストールされる。
