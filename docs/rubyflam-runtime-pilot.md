# Rubyflamルビ解析の代表移行

所有: [JO #391](https://github.com/kinoko34077/japanese-orthography/issues/391) / [Rubyflam #2](https://github.com/kinoko34077/rubyflam/issues/2) 。

- ルビ構文・正規化・字数検査の正本はRubyflam。JOの語彙・表記変換・URL別設定・UI責務を移さない。
- JOの単独UMD/CommonJS読み込み、既存Worker/VMの入口、TAR/APIのbyte-exact snapshot契約を保つため、`runtime/transform-shared.js` 内の生成範囲へRubyflamの既存classic生成物を同梱する。公開関数の委譲は5件、外部通信や個別parserを追加しない。生成物はMIT許諾文を含む。
- `runtime/manifest.json` のtransform-shared entryに生成元commit、実入力のblob、生成物blob/長さを固定する。既存module identity検査は合成runtime全体に適用する。独立して旧実装を残さない。
- 固定commitのRubyflam checkoutを用意し `node tools/sync-rubyflam.mjs <checkout>` で同一成果物の再現を確認する。生成元入力・生成物・合成runtimeの固定値に相違があれば拒否する。新版候補は信頼済みcheckoutを採用対象のfull commit SHAへ切り替えて `node tools/sync-rubyflam.mjs <checkout> --update <full SHA>` を専用開発branchで実行する。現在の埋込・manifestを検証し、Git commitの5入力blobと実bytesが一致した場合だけ、既存生成器から新しい固定値・生成範囲を機械更新する。手計算・手編集不要。候補生成は受入ではなく、差分Review・既存CIを経て別PRで採用する。2ファイルの更新が中断された場合は旧commitから復元し、再度実行する。任意のcheckoutを信頼する機構や自動fetchではない。実行時はネットワーク不要。
- この代表候補は本家直接観測・完全互換・TAR/APIの実更新・Pack origin認証・公開を意味しない。旧TAR provenanceの固定SHAは変更しない。既存の認証やsource-lockを弱めず、不一致があれば当該導入を保留する。
