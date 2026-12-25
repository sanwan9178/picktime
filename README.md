# 拾刻 (Life Assistant APP)

基于 **React Native (Expo + TypeScript)** 构建的个人生活小助理手机 APP（首版 V1.0）。

## 已实现的核心功能

1. **首页可视化表格（`src/screens/HomeScreen.tsx`）**
   - 6 列结构化表格：`事项 | 截止时间(DDL) | 剩余天数 | 分类标签 | 地点/提交方式 | 状态`
   - 自动按截止时间由近到远（由上到下）排序，实时计算剩余天数并按紧迫度红/橙/蓝/绿高亮
   - 支持关键词搜索、按状态/分类标签筛选、点击状态标签快速切换进度、点击行查看详情/修改及**原文与截图溯源**
2. **底部栏 `+` 投喂与人工确认流（`src/components/FeedAndConfirmModal.tsx`）**
   - **投喂方式**：手动输入、一键粘贴剪贴板、中文语音输入（Web 原生实时语音转文字 / 移动端 `expo-audio` 录音转写）、上传通知截图或拍照（多模态 AI 读图）
   - **强制人工确认机制**：AI 提取结果会生成可编辑的确认卡片（支持一次拆出多条事项、快捷设置 DDL、修改分类与状态），必须经用户确认后才计入首页表格
3. **设置与主流 AI 适配中心（`src/screens/SettingsScreen.tsx` & `src/services/aiService.ts`）**
   - 内置 10 类主流模型预设：**DeepSeek、通义千问、智谱 GLM、Kimi、豆包、OpenAI、Google Gemini、Anthropic Claude、硅基流动、自定义兼容接口**
   - 切换模型后自动填入默认接口地址与推荐模型名，所有字段（协议、Base URL、Model ID、API Key）均可自由修改并按服务商独立持久化
   - 支持**一键检测接口与 API Key 是否可用**（实时展示连接耗时与诊断信息）
   - 基础设置：已完成事项自动沉底/隐藏开关、顶部统计开关、自定义分类标签管理、导入示例数据与数据清理

## 运行与预览方式

```bash
cd life-assistant

# 1. 启动开发服务（手机安装 Expo Go 扫码即可真机运行）
npm start

# 2. 直接在电脑浏览器预览移动端界面
npm run web
```

> 提示：若在**网页端预览**时调用部分不支持浏览器跨域（CORS）的 AI 接口，可能会出现网络拦截提示；使用手机 **Expo Go** 真机运行或通过支持 CORS 的中转地址则不受此限制。
