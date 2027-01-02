# CLIの挙動不一致を診断する手順書

CLIの挙動が手順書と食い違う時は、CLIとSkillのどちらかが古い可能性がある。CLIとSkillは別々にリリースされるので、version番号は揃わない。番号が一致しない事を、問題の根拠にしない。

## 手順

1. 失敗したcommandの `cosense <command> --help` の出力を最後まで読み、引数・option・戻り値が手順書と合っているか確かめる。commandが見つからない時は、`cosense --help` の一覧で確かめる。確かめるのは、失敗したcommandだけでよい
2. helpと手順書が合っていれば、CLIとSkillのずれは見つかっていない。認証・URL・権限・入力データ・HTTPエラーを調べる
3. helpと手順書が食い違っていれば、症状、`cosense --version` が返すCLIのversion、helpに新しいversionの案内が出ているかをユーザーに伝え、CLIとSkillの両方を最新にしてもらう。更新の方法は https://github.com/helpfeel/cosense-cli のREADMEにある
