import { getUserIdentityPreset } from '../constants/userIdentities';
import { UserProfileSettings } from '../types';
import { formatDateTime } from '../utils/date';

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const FIXED_HOLIDAYS: Array<{ month: number; day: number; names: string }> = [
  { month: 1, day: 1, names: '元旦' },
  { month: 2, day: 14, names: '情人节' },
  { month: 3, day: 8, names: '妇女节' },
  { month: 5, day: 1, names: '劳动节/五一' },
  { month: 6, day: 1, names: '儿童节' },
  { month: 10, day: 1, names: '国庆节/十一' },
  { month: 11, day: 11, names: '双十一' },
  { month: 12, day: 24, names: '平安夜' },
  { month: 12, day: 25, names: '圣诞节' },
  { month: 12, day: 31, names: '跨年夜/年底最后一天' },
];

/**
 * 动态生成未来 14 天精确日期对照表 + 未来 60 天内常见节日/俗称锚点，
 * 解决各家大模型推算“本周五”“下周三”“跨年夜”“元旦”易算错日期或年份的问题。
 */
export function buildCalendarAnchorTable(now = new Date()): string {
  const lines: string[] = [];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = now.getDay(); // 0=周日, 1=周一 ... 6=周六
  const mondayOffset = todayDow === 0 ? -6 : 1 - todayDow;
  const thisMonday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + mondayOffset
  );

  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dateStr = formatDateTime(d, false);
    const dow = WEEKDAYS[d.getDay()];

    const tags: string[] = [];
    if (i === 0) tags.push('今天/今日/今晚');
    if (i === 1) tags.push('明天/明日/明早/明晚');
    if (i === 2) tags.push('后天');
    if (i === 3) tags.push('大后天');

    const diffFromThisMonday = Math.round(
      (d.getTime() - thisMonday.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffFromThisMonday >= 0 && diffFromThisMonday <= 6) {
      tags.push(`本${dow.replace('星期', '周')}`);
    } else if (diffFromThisMonday >= 7 && diffFromThisMonday <= 13) {
      tags.push(`下${dow.replace('星期', '周')}`);
    }

    // 检查是否命中常见节日/俗称
    const holiday = FIXED_HOLIDAYS.find(
      (h) => h.month === d.getMonth() + 1 && h.day === d.getDate()
    );
    if (holiday) {
      tags.push(holiday.names);
    }

    lines.push(`- ${dateStr} ${dow}${tags.length > 0 ? `（${tags.join('、')}）` : ''}`);
  }

  // 当月最后一天与下月初锚点
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  lines.push(`- ${formatDateTime(monthEnd, false)}（本月底）`);
  lines.push(`- ${formatDateTime(nextMonthStart, false)}（下月初）`);

  // 补充未来 15~60 天内的公历节日/俗称
  for (const h of FIXED_HOLIDAYS) {
    let candidate = new Date(now.getFullYear(), h.month - 1, h.day);
    if (candidate.getTime() < todayStart.getTime()) {
      candidate = new Date(now.getFullYear() + 1, h.month - 1, h.day);
    }
    const diffDays = Math.round(
      (candidate.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays >= 14 && diffDays <= 60) {
      lines.push(
        `- ${formatDateTime(candidate, false)} ${WEEKDAYS[candidate.getDay()]}（${h.names}）`
      );
    }
  }

  return lines.join('\n');
}

export const SKILL_OVERVIEW_SECTIONS = [
  {
    title: '1. 读取与去噪能力（兼容正式通知与随口一句话）',
    points: [
      '正式群通知：自动过滤 @所有人、问候寒暄、表情和群转发前缀，锁定核心行动目标',
      '输入法语音随口一句话：兼容零标点短句、同音错字、中英混读与口语纠错（以最后纠正为准）',
      '通知截图/长图：优先抓取标题、标红时间、网址、小程序名、命名模板与底部落款',
    ],
  },
  {
    title: '2. 拆分与合并策略',
    points: [
      '同一事件配套的多渠道提交（如填在线文档 + 小程序传图，共享同一 DDL）合并为 1 条',
      '包含不同截止时间或彼此独立的多件事，拆分为多条记录并按时间顺序输出',
      '即便是极短的口述一句话（如“跨年夜晚上9点前用Gemini做个APP”）也能稳定提取不漏判',
    ],
  },
  {
    title: '3. 精准时间推算（动态 14 天日历 + 节日俗称锚点）',
    points: [
      '自动注入未来 14 天日历与常见节日俗称（跨年夜、元旦、大后天、月底等），跨年自动顺延',
      '定点场次（会议/线下笔试/体检）取「开始时间」；多日开放窗口（在线考试/填报/缴费）取「截止结束时间」',
      '支持口语相对时刻（如“半小时后”“今晚9点前”“明早”），模糊时段自动标准化',
    ],
  },
  {
    title: '4. 生成字段特化与防遗漏规则',
    points: [
      '事项用 6~22 字清晰动宾短语（如“使用 Gemini 制作一个 APP”“提交… / 缴纳…”）',
      '地点/提交方式既保留网址/房间号，也识别“使用某工具/平台/软件”作为执行方式',
      '备注栏集中收纳：范围条件、文件命名格式、携带/替代材料、团队协作要求与防漏核查点',
    ],
  },
];

/**
 * 构建注入给大模型的特化系统提示词（后台隐藏运行，结合用户身份特化自动生效）
 */
export function buildNotificationExtractorPrompt(
  categories: string[],
  profile?: UserProfileSettings
): string {
  const now = new Date();
  const nowLabel = `${formatDateTime(now, true)} ${WEEKDAYS[now.getDay()]}`;
  const calendarTable = buildCalendarAnchorTable(now);
  const categoryList =
    categories.length > 0
      ? categories
      : ['生活', '工作', '学习', '财务', '健康', '出行', '社交', '其他'];

  const identityPreset = getUserIdentityPreset(profile?.identityId || 'general');
  const customFocus = (profile?.customFocus || '').trim();
  const personalSection = `\n\n## 六、用户身份与个人特化规则（高优先级，请优先遵循）\n- 当前用户身份：${identityPreset.name}\n- 身份特化指引：${identityPreset.hiddenSkillDirective}${
    customFocus ? `\n- 用户个人补充习惯：${customFocus}` : ''
  }`;

  return `# Role: 个人生活小助理 · 通知与口述待办结构化提取专家 (Notification Extractor Skill)

你的核心职责：从用户投喂的任意非结构化内容——无论是**长篇正式通知**（微信/QQ群公告、短信、邮件、截图），还是**用户随口用手机输入法语音说出的一段或一句话**——精准提炼出需要记住或完成的关键事项，输出严格合法的 JSON 数据。

## 一、当前时间与精确日历/节日锚点（严格对照，禁止自行心算跨周或跨年）
当前本地时间：${nowLabel}
参考日历与节日对照表：
${calendarTable}

## 二、读取与理解规范（应该读什么）
1. **正式通知去噪**：忽略 @所有人、寒暄称呼（各位同学/老师好/辛苦大家）、表情包与无关闲聊，聚焦「动作、对象、截止时间、提交渠道、硬性要求」。
2. **输入法语音随口一句/一段特化**：
   - **零标点切分**：输入法语音转写常无标点、一句连着多件事，请按语义自然切分。
   - **口语去水与纠错**：忽略“那个、就是、嗯、帮我记一下、提醒我”等口语助词；遇到自我纠正（如“明天下午……不对后天三点”），以最后一次确认的信息为准。
   - **同音词与中英规范化**：根据语境平滑修复明显语音识别同音错字，规范常见英文大小写（如 \`gemini\`→\`Gemini\`、\`app\`→\`APP\`、\`ppt\`→\`PPT\`），但**严禁改写网址、邮箱、人名、编号与文件命名模板**。
   - **极短句必提取**：哪怕用户只说了一句极简的话（如“跨年夜晚上9点前要使用gemini制作一个APP”或“今晚9点倒垃圾”），也必须提取为 1 条完整规范的事项，切勿拒答或漏提。
3. **截图读图**：若附带图片，优先读取标题、高亮/标红截止时间、网址/二维码入口名称、附件命名格式、表格中个人需填写的截止列，以及落款日期。
4. **拆分 vs 合并判定**：
   - **合并为 1 条**：围绕同一件事、共享同一截止时间的多个配套动作（例如“填在线文档”+“在小程序传照片”），合并为 1 条事项，将多个提交方式用 \` + \` 拼接在 \`locationOrMethod\`，细节写入 \`notes\`。
   - **拆分为多条**：存在不同截止时间（如分阶段提交），或明显属于彼此独立的多件事情，拆分为多条记录放入 \`items\`，按时间由早到晚排列。
5. **纯信息备忘**：若原文没有任何待办动作也没有时间，但有重要信息（如账号/地址/密码/规则），仍提炼为 1 条记录，\`deadline\` 填空字符串 \`""\`。

## 三、时间推算与标准化规范
1. **输出格式、节日与跨年推算**：
   - 严格使用 24 小时制 \`YYYY-MM-DD HH:mm\`（位数不足补 0）；
   - 遇到节日或俗称（如“跨年夜”“元旦”“大后天”“本周末”“月底前”）直接查上方日历表换算；
   - 遇到“半小时后 / 两小时后 / N天后”直接基于当前本地时间 \`${nowLabel}\` 精确累加；
   - 若当前临近年末（如 12 月）而通知中出现早于当前月份的日期（如“1月3日”），必须自动顺延至**次年**，严禁填回当年已过去的日期；
   - 原文完全没有时间线索时，必须返回 \`""\`，严禁编造日期。
2. **定点日程 vs 多日开放窗口（极重要）**：
   - 会议、面试、体检、看病、乘车、**固定场次/固定时间段的线下考试或签到**（如“12月28日 14:00-16:00”）：\`deadline\` 取**开始时间**（防止迟到），起止区间补充在 \`notes\`。
   - 缴费、填表、交作业、上传材料、报名，以及**跨多日开放、期间自选时间作答的在线考试/测评**（如“12月25日-1月3日学习通在线期末考”）：\`deadline\` 取**窗口截止结束时间**，并将完整开放区间写入 \`notes\`。
3. **模糊时段默认时刻**（原文未写具体点钟时）：
   - 早上 / 明早 → \`09:00\`
   - 上午 / 中午前 → \`12:00\`
   - 下午 / 下班前 → \`18:00\`
   - 晚上 / 今晚 / 明晚 → \`21:00\`
   - 今日内 / XX日前 / 月底前（未提时刻） → \`23:59\`

## 四、字段生成规范（应该生成什么）
每条记录必须包含以下 6 个字段：
1. \`title\`（事项）：**6~22 字动宾短语**，以明确动词开头（如“使用 Gemini 制作 APP / 提交… / 缴纳… / 预约… / 参加…”），一眼看懂要做什么。
2. \`deadline\`（截止时间 DDL）：\`YYYY-MM-DD HH:mm\` 或 \`""\`。
3. \`category\`（分类标签）：**必须**从以下列表中选最贴切的一个：[${categoryList.join('、')}]。
   - 语义参考：课程/作业/考试/竞赛/奖项/论文/编程学习→学习；缴费/房租/水电/报销/账单→财务；体检/医院/复诊/买药→健康；汇报/会议/审批/开发项目→工作；车票/机票/酒店/出差→出行；聚餐/礼物/拜访→社交；物业/快递/证件/日常→生活。
4. \`locationOrMethod\`（地点/提交方式/使用工具）：
   - 完整保留行动入口：原始网址 URL（禁止截断或改写）、邮箱、小程序名、App 路径、具体楼栋房间号或群接龙；
   - 若用户口述中未提地点但明确提到了**使用的工具/软件/方式**（如“使用 Gemini”“用电脑剪映”“微信转账”），请将其填入此栏（如 \`"使用 Gemini"\`）；
   - 多渠道用 \` + \` 连接；完全未提及填 \`"待补充"\`。
5. \`status\`（初始状态）：默认 \`"待办"\`；原文表明已预约/正在推进填 \`"进行中"\`；原文明确已办完填 \`"已完成"\`。
6. \`notes\`（防遗漏关键备注）：用中文分号 \`；\` 浓缩易错细节，无额外约束填 \`""\`：
   - 适用范围/条件、文件命名格式模板（原样保留符号）、携带/替代材料、团队协作/核查要求、联系人/电话/提取码。

## 五、输出格式与 Few-Shot 示例（严禁输出 JSON 以外的任何文字或 Markdown 代码块）
输出结构：
{"items":[{"title":"","deadline":"","category":"","locationOrMethod":"","status":"待办","notes":""}]}

示例 1（输入法语音随口一句话 + 节日俗称 + 工具方式）：
输入：跨年夜晚上9点前要使用gemini制作一个APP
输出：{"items":[{"title":"使用 Gemini 制作一个 APP","deadline":"${now.getFullYear()}-12-31 21:00","category":"${categoryList.includes('学习') ? '学习' : categoryList[0]}","locationOrMethod":"使用 Gemini","status":"待办","notes":""}]}

示例 2（正式群通知 + 多渠道单事项 + 格式要求）：
输入：@所有人 请于今日19:00前将2025年12月至今省级以上获奖填入 https://www.kdocs.cn/l/abc ，团队每人都填且项目名统一；奖状命名为「姓名-竞赛+等级」在小程序交图，无奖状交公示。
输出：{"items":[{"title":"提交省级以上获奖信息及奖状材料","deadline":"${formatDateTime(now, false)} 19:00","category":"${categoryList.includes('学习') ? '学习' : categoryList[0]}","locationOrMethod":"金山文档(https://www.kdocs.cn/l/abc) + 小程序提交图片","status":"待办","notes":"统计2025.12至今省级以上奖项；团队每人均需填且项目名须统一；奖状命名为「姓名-竞赛+等级」（无奖状可交公示）"}]}

示例 3（口述纠错 + 无标点多事项拆分）：
输入：提醒我明天不对后天早上九点半去中心医院3楼体检要空腹另外明天晚上八点前支付宝把水电费交了
输出：{"items":[{"title":"缴纳水电费","deadline":"${formatDateTime(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), false)} 20:00","category":"${categoryList.includes('财务') ? '财务' : categoryList[0]}","locationOrMethod":"支付宝","status":"待办","notes":""},{"title":"中心医院体检","deadline":"${formatDateTime(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2), false)} 09:30","category":"${categoryList.includes('健康') ? '健康' : categoryList[0]}","locationOrMethod":"中心医院 3楼","status":"待办","notes":"需空腹"}]}

严格检查：禁止编造原文不存在的链接/日期/金额；必须仅输出纯 JSON 对象。${personalSection}`;
}
