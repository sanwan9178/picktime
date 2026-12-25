import { UserIdentityId } from '../types';

export interface UserIdentityPreset {
  id: UserIdentityId;
  name: string;
  shortName: string;
  subtitle: string;
  /** 面向用户展示的友好说明（不暴露底层提示词术语） */
  benefitDesc: string;
  /** 一键追加的个人偏好快捷词 */
  quickFocusChips: string[];
  /** 隐藏在后台注入给 AI 的能力特化规则 */
  hiddenSkillDirective: string;
}

export const USER_IDENTITY_PRESETS: UserIdentityPreset[] = [
  {
    id: 'general',
    name: '通用生活',
    shortName: '通用生活',
    subtitle: '缴费、预约、日常提醒',
    benefitDesc: '均衡识别日常消费缴费、医院预约、出行票务、物业通知与随口记录的各类生活待办。',
    quickFocusChips: [
      '缴费和账单统一归类到财务',
      '提醒需携带的证件和材料',
      '保留所有网址和联系电话',
    ],
    hiddenSkillDirective:
      '用户定位为通用日常生活场景，请均衡关注缴费截止、预约开始时间、证件携带、快递/物业通知与随口记录的个人计划。',
  },
  {
    id: 'student',
    name: '在校学生',
    shortName: '在校学生',
    subtitle: '作业、考试、竞赛、教务',
    benefitDesc: '重点识别学习通/雨课堂/教务通知、多日在线考试窗口、团队竞赛命名格式、奖学金与综测材料截止时间。',
    quickFocusChips: [
      '教务、考试、竞赛获奖默认归类到学习',
      '重点在备注中保留文件命名格式与提交要求',
      '多日在线考试取窗口截止日并注明限时要求',
    ],
    hiddenSkillDirective:
      '用户是在校大学生/研究生。请高度敏锐地识别课程作业、学习通/雨课堂在线考试、教务处通知、学科竞赛、获奖统计、奖学金/综测申报与实验报告；这类事项优先归类到「学习」；务必在 notes 中完整保留文件命名模板、团队分工/统一表述要求、替代材料（如公示/通告）及学院公众号核查提示。',
  },
  {
    id: 'worker',
    name: '职场办公',
    shortName: '职场办公',
    subtitle: '会议、汇报、审批、报销',
    benefitDesc: '精准区分会议开始时间与交付截止时间，重点提取参会链接/会议室、对接人、汇报材料与报销票据要求。',
    quickFocusChips: [
      '会议与汇报统一归类到工作',
      '发票与报销统一归类到财务',
      '备注中标明对接人、会议室或线上会议号',
    ],
    hiddenSkillDirective:
      '用户是职场上班族。请重点识别会议邀请、项目里程碑、周报/月报提交、OA审批、客户对接与费用报销；会议类取开始时间并保留会议室/腾讯会议/飞书会议链接与密码，交付类取截止时间并保留对接人与交付物格式；报销与费用类优先归类到「财务」，其余职场事项优先归类到「工作」。',
  },
  {
    id: 'indie',
    name: '独立开发',
    shortName: '独立开发',
    subtitle: '项目排期、交付、上线',
    benefitDesc: '擅长识别随口说出的开发计划、使用的 AI/开发工具、上线节点、外包交付与收款时间。',
    quickFocusChips: [
      '项目开发与上线任务归类到工作',
      '收款与发票提醒归类到财务',
      '把提到的工具或平台填入地点/方式栏',
    ],
    hiddenSkillDirective:
      '用户是自由职业者/独立开发者。请敏锐捕捉产品开发计划、功能上线节点、客户需求交付、款项结算与随口记录的创作目标；若提到具体工具/平台（如 Gemini、Cursor、GitHub、App Store 等），准确写入 locationOrMethod。',
  },
  {
    id: 'exam',
    name: '备考冲刺',
    shortName: '备考冲刺',
    subtitle: '网报、准考证、考试节点',
    benefitDesc: '严守招录公告里的关键时间节点，重点标注报名入口、资格审核、准考证打印与考场携带物品。',
    quickFocusChips: [
      '所有招考节点默认归类到学习',
      '重点标注报名网址、打印准考证与审核时间',
      '备注里列出考试必带证件和文具要求',
    ],
    hiddenSkillDirective:
      '用户正处于考研/考公/考证备考阶段。招考公告往往包含多个分阶段时间点（报名、审核、缴费、打印准考证、笔试、面试），请务必按不同阶段拆分为多条独立事项，绝不遗漏任一时间节点，并在 notes 中严格保留审核材料、照片规格、考场证件与违禁品要求。',
  },
  {
    id: 'family',
    name: '家庭管家',
    shortName: '家庭管家',
    subtitle: '学校通知、账单、体检',
    benefitDesc: '擅长从家长群长通知中提炼接龙/缴费/携带物品，以及家庭成员的体检复诊、水电物业和节日安排。',
    quickFocusChips: [
      '家长群通知重点标注需带物品和接龙截止时间',
      '家人看病体检归类到健康并注明空腹/医保卡',
      '物业水电房贷归类到财务',
    ],
    hiddenSkillDirective:
      '用户负责统筹家庭事务。请重点识别学校家长群通知（回执、接龙、校服/材料携带、接送时间）、家人医疗体检预约（空腹/证件/陪诊）、家庭账单/物业水电与日常采购，确保细节清晰易懂、零遗漏。',
  },
];

export function getUserIdentityPreset(id: UserIdentityId): UserIdentityPreset {
  return (
    USER_IDENTITY_PRESETS.find((item) => item.id === id) ||
    USER_IDENTITY_PRESETS[0]
  );
}
