export interface ScreenInfo {
  width: number; height: number; safeTop: number; safeBottom: number;
  safeLeft: number; safeRight: number; menuBottom: number;
}
interface WxScreenApi {
  getWindowInfo?: () => { windowWidth: number; windowHeight: number;
    safeArea?: { top: number; bottom: number; left: number; right: number } };
  getMenuButtonBoundingClientRect?: () => { bottom: number };
}

export function readScreenInfo(width: number, height: number): ScreenInfo {
  const fallback: ScreenInfo = { width, height, safeTop: 0, safeBottom: 0, safeLeft: 0, safeRight: 0, menuBottom: 0 };
  const wxApi = (globalThis as unknown as { wx?: WxScreenApi }).wx;
  if (!wxApi?.getWindowInfo) return fallback;
  try {
    const info = wxApi.getWindowInfo();
    const menu = wxApi.getMenuButtonBoundingClientRect?.();
    if (!(info.windowWidth > 0 && info.windowHeight > 0)) return fallback;
    return {
      width: info.windowWidth, height: info.windowHeight, safeTop: info.safeArea?.top ?? 0,
      safeBottom: Math.max(0, info.windowHeight - (info.safeArea?.bottom ?? info.windowHeight)),
      safeLeft: info.safeArea?.left ?? 0,
      safeRight: Math.max(0, info.windowWidth - (info.safeArea?.right ?? info.windowWidth)),
      menuBottom: menu?.bottom ?? 0,
    };
  } catch { return fallback; }
}

/** Centered Cocos UI coordinates; screen insets are device logical pixels. */
export function computeHudLayout(width: number, height: number, info: ScreenInfo): { topY: number; pauseX: number } {
  const topInset = Math.max(info.safeTop, info.menuBottom) * height / info.height;
  return {
    topY: height / 2 - Math.max(100, topInset + 24 + 58),
    pauseX: width / 2 - Math.max(24, info.safeRight * width / info.width + 16) - 41,
  };
}
