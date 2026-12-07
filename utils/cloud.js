// WorkBuddy Cloud 客户端：endpoint / publishableKey 来自应用开通时返回的 publicConfig。
const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');

const cloud = createMiniProgramWorkBuddyCloud({
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_TWT7NWTjHK3nOgY9zpegp6_5cf0i3TX6Z5YHZueKtwUG2MYxpbNOWD8',
    wx: createDiagnosticWx(wx),
});

module.exports = { cloud };
