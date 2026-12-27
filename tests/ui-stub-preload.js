// The app page's bridges for tests: every call answers at once with nothing in particular.
const any = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : () => Promise.resolve(null)) });
window.kd = any({ api: async () => ({ status: 200, data: {} }), settings: async () => ({ lang: 'en', out: 'D:\\K Downloader', version: '0.0.0' }), browserShow: () => {}, onNavigate: () => {}, onLookup: () => {}, onToast: () => {} });
window.kdm = any({ init: async () => ({ lang: 'en', queue: { queues: [{ id: 'main', main: true }] }, out: 'D:\\K Downloader', sounds: {} }), list: async () => ({ jobs: [] }) });
