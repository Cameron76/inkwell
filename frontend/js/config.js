'use strict';

 export const STORAGE_KEY = 'shadcn_kb_v5';
 export const PREFS_KEY = 'shadcn_kb_prefs_v5';
 export const TODAY_STR = '2026-12-28';

 export const IMG = {
 city: './assets/images/city.jpg',
 tokyo: './assets/images/tokyo.jpg',
 bauhaus: './assets/images/bauhaus.jpg',
 zen: './assets/images/zen.jpg'
 };

 export const ACCENT_THEMES = [
 { id: 'oat', swatch: '#6E6259', bgSwatch: '#ECE7DF', darkBgSwatch: '#24211E', zhCN: '燕麦奶灰', zhTW: '燕麥奶灰', en: 'Oat Linen' },
 { id: 'mist', swatch: '#5B768E', bgSwatch: '#E3E9EE', darkBgSwatch: '#1C242B', zhCN: '雾霾灰蓝', zhTW: '霧霾灰藍', en: 'Mist Blue' },
 { id: 'sage', swatch: '#667B68', bgSwatch: '#E4EAE1', darkBgSwatch: '#1D241E', zhCN: '豆沙灰绿', zhTW: '豆沙灰綠', en: 'Sage Olive' },
 { id: 'taro', swatch: '#7F6E8E', bgSwatch: '#EAE4EE', darkBgSwatch: '#221E28', zhCN: '烟灰香芋', zhTW: '煙灰香芋', en: 'Dusty Taro' },
 { id: 'clay', swatch: '#A66E58', bgSwatch: '#EFE5DC', darkBgSwatch: '#261F1C', zhCN: '陶土暖橘', zhTW: '陶土暖橘', en: 'Terracotta' },
 { id: 'rose', swatch: '#9E6B73', bgSwatch: '#EFE5E7', darkBgSwatch: '#261D20', zhCN: '干枯玫瑰', zhTW: '乾枯玫瑰', en: 'Dried Rose' }
 ];

 // Complete i18n Dictionary (zh-CN, zh-TW, en)

export const LEGACY_THEME_MAP = { zinc: 'oat', blue: 'mist', green: 'sage', violet: 'taro', orange: 'clay', rose: 'rose' };

export const PLATFORM_RULES = [
 { id: 'wechat', name: '微信公众号', match: /mp\.weixin\.qq\.com/i, domain: 'mp.weixin.qq.com', level: 'medium', levelText: '需去防盗链', crawlSupport: '静态 DOM 完整，需清理跟踪参数', imageNote: 'mmbiz.qpic.cn 开启防盗链，正式版需后端代理下载转存', recommendation: '后端 Readability + 图片本地化 / 浏览器插件' },
 { id: 'zhihu', name: '知乎 / 专栏', match: /(zhihu\.com|zhuanlan\.zhihu\.com)/i, domain: 'zhuanlan.zhihu.com', level: 'low', levelText: '强反爬/登录墙', crawlSupport: '未登录常触发 403 或验证弹窗', imageNote: 'zhimg.com 图片带防盗链与懒加载属性，需提取原图转存', recommendation: '浏览器扩展（带登录态提取）或手动导入' },
 { id: 'xhs', name: '小红书', match: /(xiaohongshu\.com|xhslink\.com)/i, domain: 'xiaohongshu.com', level: 'low', levelText: '强反爬/动态签名', crawlSupport: '接口含动态签名，无法纯前端直抓', imageNote: '多图轮播链接具时效性，需批量下载本地保存', recommendation: '浏览器剪藏插件提取已渲染 DOM + 批量存图' },
 { id: 'sspai', name: '少数派', match: /sspai\.com/i, domain: 'sspai.com', level: 'high', levelText: '高适配', crawlSupport: '正文结构清晰，支持直接提取 Markdown', imageNote: '图片 CDN 公开无防盗链，可直接抓取', recommendation: '直接粘贴网址抓取' },
 { id: 'juejin', name: '稀土掘金', match: /juejin\.cn/i, domain: 'juejin.cn', level: 'high', levelText: '高适配', crawlSupport: '技术文章与代码块规范，解析度高', imageNote: '配图可直接读取并归档', recommendation: '直接粘贴网址抓取' },
 { id: 'bilibili', name: 'B站专栏', match: /bilibili\.com\/(read|opus)/i, domain: 'bilibili.com/read', level: 'medium', levelText: '中等适配', crawlSupport: '新版 Opus 为动态渲染，需无头渲染或代理', imageNote: 'i0.hdslb.com 图片需去 Referer 或转存本地', recommendation: '无头渲染抓取 + 图片转存' },
 { id: 'substack_medium', name: 'Medium / Substack', match: /(medium\.com|substack\.com)/i, domain: 'medium.com / substack.com', level: 'high', levelText: '高适配', crawlSupport: '公开文章语义化极佳（付费墙除外）', imageNote: '插图与图注可直接保留', recommendation: '直接粘贴网址抓取' },
 { id: 'blog_github', name: 'GitHub / 独立博客 / Notion', match: /(github\.com|notion\.site|blog\.|\.io|\.dev)/i, domain: 'github.com / Blogs', level: 'high', levelText: '极高适配', crawlSupport: '原生 Markdown 或纯净 HTML', imageNote: '无防盗链，图片与正文抓取最稳定', recommendation: '直接粘贴网址抓取' }
 ];

 export function detectPlatform(url) {
 if (!url || !url.trim()) return null;
 for (const p of PLATFORM_RULES) if (p.match.test(url)) return p;
 if (/^https?:\/\//i.test(url.trim())) {
 return { id: 'generic', name: '通用网页 / Blog', level: 'high', levelText: '标准适配', crawlSupport: '自动提取正文与 Markdown 配图', imageNote: '自动解析图片链接，若遇防盗链可手动导入', recommendation: '直接粘贴网址抓取' };
 }
 return null;
 }

 export const DEFAULT_DATA = {
 articles: [
 {
 id: 'a1',
 title: '构建个人数字花园：从信息囤积到知识生长',
 url: 'https://sspai.com/post/demo-local-first',
 domain: 'sspai.com',
 platform: '少数派',
 savedAt: '2026-12-24',
 readTime: '6 min',
 tags: ['知识管理', '写作', '数字花园'],
 starred: true,
 unread: false,
 coverImage: IMG.bauhaus,
 images: [IMG.bauhaus, IMG.city],
 content: `传统的博客往往按照时间倒序排列，旧文章很快沉入河底。而“数字花园”更像是一片精心照料的苗圃：每一篇笔记都是处于不同生长阶段的植物。\n\n![概念结构插图](${IMG.bauhaus})\n\n> 知识库真正的价值不在于你收藏了多少篇未读文章，而在于你用自己的语言重新编织了多少连接。\n\n在搭建个人知识库时，有三个原则尤为重要：\n\n1. 低摩擦输入：看到好文章连同配图一键本地存档。\n2. 双向关联行动：把值得实践的文章直接转为任务子步骤。\n3. 定期修剪与输出：完成“输入—消化—产出”的闭环。`,
 highlights: ['知识库真正的价值不在于你收藏了多少篇未读文章，而在于你用自己的语言重新编织了多少连接。']
 },
 {
 id: 'a2',
 title: '微信公众号长文存档实践：如何彻底解决防盗链裂图',
 url: 'https://mp.weixin.qq.com/s/demo-knowledge-system',
 domain: 'mp.weixin.qq.com',
 platform: '微信公众号',
 savedAt: '2026-12-19',
 readTime: '5 min',
 tags: ['微信存档', '防盗链', '架构'],
 starred: true,
 unread: true,
 coverImage: IMG.tokyo,
 images: [IMG.tokyo],
 content: `微信公众号文章的图片默认带有 Referer 校验，直接复制链接往往会裂图。\n\n![防盗链转存流程](${IMG.tokyo})\n\n> 在服务端抓取 HTML 时，并行下载所有 data-src 图片保存到本地目录，再将正文中的图片地址替换为本地路径，即可实现永久图文留存。`,
 highlights: []
 },
 {
 id: 'a3',
 title: '为什么简洁的本地优先工具比云端巨无霸更长寿',
 url: 'https://juejin.cn/post/demo-shadcn-ui',
 domain: 'juejin.cn',
 platform: '稀土掘金',
 savedAt: '2026-12-11',
 readTime: '4 min',
 tags: ['工具', 'Local-First', '效率'],
 starred: false,
 unread: false,
 coverImage: IMG.zen,
 images: [IMG.zen],
 content: `Local-First（本地优先）软件理念强调：你的数据首先属于你自己的设备，格式应当开放透明（如 Markdown 与 JSON），即使某个云服务停止运营，你的剪藏与任务依然完好无损。\n\n![静谧水面隐喻](${IMG.zen})`,
 highlights: ['你的数据首先属于你自己的设备，格式应当开放透明']
 }
 ],
 tasks: [
 {
 id: 't_root_1',
 title: '搭建个人知识库 1.0（文章存档 + 多层级任务）',
 category: '核心项目',
 priority: 'high',
 deadline: '2026-12-31',
 done: false,
 expanded: true,
 children: [
 {
 id: 't_1_1',
 title: '前端界面与交互体系',
 deadline: '2026-12-28',
 done: true,
 expanded: true,
 children: [
 { id: 't_1_1_1', title: '接入 shadcn/ui 多配色主题与中英繁三语切换', done: true, focusToday: false, expanded: false, children: [] },
 { id: 't_1_1_2', title: '打通文章与任务的双向关联与今日聚焦视图', done: true, focusToday: true, linkedArticleId: 'a1', expanded: false, children: [] }
 ]
 },
 {
 id: 't_1_2',
 title: '后端文章爬取与图片本地化服务',
 deadline: '2026-12-30',
 done: false,
 expanded: true,
 children: [
 {
 id: 't_1_2_1',
 title: '适配微信公众号与少数派正文解析',
 done: false,
 expanded: true,
 children: [
 { id: 't_1_2_1_1', title: '使用 Readability 提取纯净 Markdown', done: true, focusToday: false, expanded: false, children: [] },
 { id: 't_1_2_1_2', title: '下载 mmbiz.qpic.cn 防盗链图片并重映射本地路径', deadline: '2026-12-29', done: false, focusToday: true, linkedArticleId: 'a2', expanded: false, children: [] }
 ]
 },
 { id: 't_1_2_2', title: '开发浏览器剪藏插件以适配知乎与小红书登录态', deadline: '2026-12-31', done: false, focusToday: true, expanded: false, children: [] }
 ]
 }
 ]
 },
 {
 id: 't_root_2',
 title: '2027 Q1 深度阅读与研究计划',
 category: '学习专题',
 priority: 'medium',
 deadline: '2027-01-15',
 done: false,
 expanded: true,
 children: [
 {
 id: 't_2_1',
 title: 'Local-First 架构资料整理',
 deadline: '2027-01-05',
 done: false,
 expanded: true,
 children: [
 { id: 't_2_1_1', title: '精读本地优先长文并提炼 3 条核心架构原则', deadline: '2026-12-30', done: false, focusToday: false, linkedArticleId: 'a3', expanded: false, children: [] },
 { id: 't_2_1_2', title: '输出一篇 2000 字对比总结文档', deadline: '2027-01-05', done: false, focusToday: false, expanded: false, children: [] }
 ]
 }
 ]
 }
 ]
 };

export const DEMO_ARTICLES = {
 'https://mp.weixin.qq.com/s/demo-knowledge-system': { title: '微信公众号长文存档实践：如何彻底解决防盗链裂图', domain: 'mp.weixin.qq.com', platform: '微信公众号', tags: ['微信存档', '防盗链'], coverImage: IMG.city, images: [IMG.city, IMG.bauhaus], content: `微信公众号文章的图片默认带有 Referer 校验，服务端并行下载图片并重映射本地路径即可永久保存。\n\n![防盗链转存流程](${IMG.city})` },
 'https://zhuanlan.zhihu.com/p/demo-reading-method': { title: '知乎高赞专栏：如何用卡片法把阅读转化为长期复利', domain: 'zhuanlan.zhihu.com', platform: '知乎 / 专栏', tags: ['知乎', '卡片笔记'], coverImage: IMG.bauhaus, images: [IMG.bauhaus], content: `知乎专栏包含大量深度长文，通过浏览器剪藏扩展直接提取 DOM 与原图最为稳定。\n\n![卡片结构示例](${IMG.bauhaus})` },
 'https://www.xiaohongshu.com/explore/demo-desk-setup': { title: '极简桌面与效率工作流分享（多图本地归档示例）', domain: 'xiaohongshu.com', platform: '小红书', tags: ['小红书', '效率'], coverImage: IMG.tokyo, images: [IMG.tokyo, IMG.zen, IMG.bauhaus], content: `小红书多图轮播打包本地留存示例。\n\n![自然光桌面](${IMG.tokyo})\n\n![细节](${IMG.zen})` },
 'https://sspai.com/post/demo-local-first': { title: '少数派精选：Local-First 个人知识库的极简架构指南', domain: 'sspai.com', platform: '少数派', tags: ['少数派', 'Local-First'], coverImage: IMG.zen, images: [IMG.zen, IMG.city], content: `少数派的文章结构规范且图片无防盗链，适合直接通过 URL 爬取正文与全部插图。\n\n![极简架构](${IMG.zen})` }
 };
