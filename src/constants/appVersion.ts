/**
 * 拾刻版本与更新配置
 * 发版时请同步更新 app.json 中的 version 字段，并在此填写你的线上 version.json 或 GitHub Releases API 地址。
 */
export const APP_VERSION = '1.4.1';
export const APP_BUILD_NUMBER = 5;

/**
 * 默认远程更新清单地址（打包发布前填入你自己的线上地址，所有用户即可自动收到更新推送）：
 * - 自定义 JSON 示例：https://your-domain.com/shike/version.json
 * - GitHub Releases 示例：https://api.github.com/repos/你的用户名/你的仓库名/releases/latest
 */
export const DEFAULT_UPDATE_MANIFEST_URL =
  'https://api.github.com/repos/sanwan9178/picktime/releases/latest';
