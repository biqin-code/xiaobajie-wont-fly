import { _decorator, Color, Component, Graphics, HorizontalTextAlignment, Label, Node, resources, Sprite, SpriteFrame, tween, Tween, UITransform, Vec3, VerticalTextAlignment, view } from 'cc';
import { computeHudLayout, readScreenInfo } from '../platform/ScreenLayout';

const { ccclass } = _decorator;

@ccclass('FormalGameUI')
export class FormalGameUI extends Component {
  private readonly viewportHeight = Math.max(1334, view.getVisibleSize().height);
  private home: Node | null = null;
  private hud: Node | null = null;
  private pause: Node | null = null;
  private result: Node | null = null;
  private scoreLabel: Label | null = null;
  private resultScore: Label | null = null;
  private onPause: (() => void) | null = null;
  private onToggleMusic: (() => void) | null = null;
  private onToggleSfx: (() => void) | null = null;
  private readonly controls: Node[] = [];
  private readonly musicLabels: Label[] = [];
  private readonly sfxLabels: Label[] = [];
  private readonly bestLabels: Label[] = [];
  private bestScore = 0;
  private scorePanel: Node | null = null;
  private pauseButton: Node | null = null;

  public initialize(onPause: () => void, onToggleMusic?: () => void, onToggleSfx?: () => void): void {
    if (this.home) return;
    this.onPause = onPause;
    this.onToggleMusic = onToggleMusic ?? null;
    this.onToggleSfx = onToggleSfx ?? null;
    this.home = this.createHome();
    this.hud = this.createHud();
    this.pause = this.createOverlay('PausePanel', '暂停', '点击屏幕继续', 'ui/panels/panel_jade/spriteFrame');
    this.createSoundControls(this.pause, -108);
    this.result = this.createResult();
    this.showReady();
    view.on('design-resolution-changed', this.layoutHud, this);
  }

  protected override onDestroy(): void {
    view.off('design-resolution-changed', this.layoutHud, this);
  }

  public setBestScore(score: number): void {
    this.bestScore = score;
    for (const label of this.bestLabels) label.string = `最高分：${score}`;
  }

  public setSoundSettings(music: boolean, sfx: boolean): void {
    for (const label of this.musicLabels) label.string = `音乐：${music ? '开' : '关'}`;
    for (const label of this.sfxLabels) label.string = `音效：${sfx ? '开' : '关'}`;
  }

  /** Global input is separate from UI bubbling: exclude controls from flight/resume. */
  public blocksGameplayInput(location: Readonly<{ x: number; y: number }>): boolean {
    const visible = view.getVisibleSize();
    const x = location.x - visible.width / 2;
    const y = location.y - visible.height / 2;
    return this.controls.some((control) => {
      if (!control.activeInHierarchy) return false;
      const size = control.getComponent(UITransform)?.contentSize;
      return !!size && Math.abs(x - control.position.x) <= size.width / 2
        && Math.abs(y - control.position.y) <= size.height / 2;
    });
  }

  public showReady(): void {
    if (this.home) this.home.active = true;
    if (this.hud) this.hud.active = false;
    if (this.pause) this.pause.active = false;
    if (this.result) this.result.active = false;
    this.setScore(0);
  }

  public showPlaying(): void {
    if (this.home) this.home.active = false;
    if (this.hud) this.hud.active = true;
    if (this.pause) this.pause.active = false;
    if (this.result) this.result.active = false;
  }

  public showPaused(): void {
    if (this.pause) this.pause.active = true;
  }

  public hidePaused(): void {
    if (this.pause) this.pause.active = false;
  }

  public showGameOver(score: number): void {
    if (this.pause) this.pause.active = false;
    if (this.result) this.result.active = true;
    if (this.resultScore) this.resultScore.string = `${score}`;
  }

  public setScore(score: number): void {
    if (!this.scoreLabel) return;
    this.scoreLabel.string = `${score}`;
    if (score <= 0) {
      this.scoreLabel.node.setScale(1, 1, 1);
      return;
    }
    Tween.stopAllByTarget(this.scoreLabel.node);
    this.scoreLabel.node.setScale(1.34, 0.82, 1);
    tween(this.scoreLabel.node)
      .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();
  }

  private createHome(): Node {
    const root = this.createRoot('HomeScreen');
    const title = this.createSprite(root, 'GameTitle', 'ui/title/game_title/spriteFrame', 560, 250, 0, 315);
    title.setScale(0.94, 0.94, 1);
    this.createLabel(root, 'StartHint', '连续点击屏幕起飞 · 停止点击下降', 28, 640, 52, 0, -140, new Color(25, 67, 83));
    this.bestLabels.push(this.createLabel(root, 'HomeBestScore', '最高分：0', 28, 500, 48, 0, -208, new Color(25, 67, 83)));
    this.createSoundControls(root, -300);
    return root;
  }

  private createHud(): Node {
    const root = this.createRoot('HUD');
    this.scorePanel = this.createSprite(root, 'ScorePanel', 'ui/panels/panel_jade/spriteFrame', 190, 116, 0, 0);
    this.scoreLabel = this.createLabel(root, 'Score', '0', 58, 160, 90, 0, 0, new Color(255, 247, 210));
    this.pauseButton = this.createSprite(root, 'PauseButton', 'ui/icons/icon_pause/spriteFrame', 82, 82, 0, 0);
    this.bindControl(this.pauseButton, () => this.onPause?.());
    this.layoutHud();
    return root;
  }

  private createResult(): Node {
    const root = this.createRoot('ResultScreen');
    this.createDim(root);
    // The cloud panel shares the sky, jade and gilt palette used by the world art.
    this.createSprite(root, 'ResultPanel', 'ui/panels/panel_cloud/spriteFrame', 600, 470, 0, 20);
    this.createLabel(root, 'ResultTitle', '本局结束', 48, 480, 75, 0, 118, new Color(25, 67, 83));
    this.createLabel(root, 'ScoreCaption', '飞越通道', 28, 380, 40, 0, 50, new Color(47, 107, 103));
    this.resultScore = this.createLabel(root, 'ResultScore', '0', 70, 300, 80, 0, -22, new Color(180, 100, 39));
    this.bestLabels.push(this.createLabel(root, 'ResultBestScore', `最高分：${this.bestScore}`, 24, 380, 36, 0, -80, new Color(47, 107, 103)));
    this.createSprite(root, 'RetryButton', 'ui/panels/button_jade/spriteFrame', 300, 108, 0, -150);
    this.createSprite(root, 'RetryIcon', 'ui/icons/icon_retry/spriteFrame', 46, 46, -118, -150);
    // The label is centered on the button itself; the icon is decorative and sits outside the text bounds.
    this.createLabel(root, 'RetryText', '点击重开', 34, 220, 60, 0, -150, new Color(255, 247, 210));
    return root;
  }

  private layoutHud(): void {
    const visible = view.getVisibleSize();
    const layout = computeHudLayout(visible.width, visible.height, readScreenInfo(visible.width, visible.height));
    this.scorePanel?.setPosition(0, layout.topY, 0);
    this.scoreLabel?.node.setPosition(0, layout.topY + 1, 0);
    this.pauseButton?.setPosition(layout.pauseX, layout.topY, 0);
  }

  private createSoundControls(root: Node, y: number): void {
    const music = this.createSprite(root, 'MusicToggle', 'ui/panels/button_jade/spriteFrame', 220, 64, -120, y);
    const sfx = this.createSprite(root, 'SfxToggle', 'ui/panels/button_jade/spriteFrame', 220, 64, 120, y);
    this.musicLabels.push(this.createLabel(music, 'MusicText', '音乐：开', 25, 180, 46, 0, 0, new Color(25, 67, 83)));
    this.sfxLabels.push(this.createLabel(sfx, 'SfxText', '音效：开', 25, 180, 46, 0, 0, new Color(25, 67, 83)));
    this.bindControl(music, () => this.onToggleMusic?.());
    this.bindControl(sfx, () => this.onToggleSfx?.());
  }

  private bindControl(node: Node, action: () => void): void {
    this.controls.push(node);
    let lastActivation = -Infinity;
    const activate = (): void => {
      const now = Date.now();
      if (now - lastActivation < 160) return;
      lastActivation = now;
      action();
    };
    node.on(Node.EventType.TOUCH_END, activate, this);
    node.on(Node.EventType.MOUSE_UP, activate, this);
  }

  private createOverlay(name: string, title: string, prompt: string, panelPath: string): Node {
    const root = this.createRoot(name);
    this.createDim(root);
    this.createSprite(root, `${name}Art`, panelPath, 500, 350, 0, 20);
    this.createLabel(root, `${name}Title`, title, 56, 360, 80, 0, 80, new Color(25, 67, 83));
    this.createLabel(root, `${name}Prompt`, prompt, 30, 360, 55, 0, -35, new Color(47, 107, 103));
    return root;
  }

  private createRoot(name: string): Node {
    const root = new Node(name);
    root.layer = this.node.layer;
    root.addComponent(UITransform).setContentSize(750, this.viewportHeight);
    this.node.addChild(root);
    return root;
  }

  private createDim(parent: Node): void {
    const dim = new Node('Dim');
    dim.layer = parent.layer;
    dim.addComponent(UITransform).setContentSize(750, this.viewportHeight);
    const graphics = dim.addComponent(Graphics);
    graphics.fillColor = new Color(19, 32, 44, 145);
    graphics.rect(-375, -this.viewportHeight / 2, 750, this.viewportHeight);
    graphics.fill();
    parent.addChild(dim);
  }

  private createSprite(parent: Node, name: string, path: string, width: number, height: number, x: number, y: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(width, height);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    if (path.indexOf('ui/panels/') === 0) sprite.type = Sprite.Type.SLICED;
    parent.addChild(node);
    resources.load(path, SpriteFrame, (error, frame) => {
      if (!sprite.isValid) return;
      if (error) console.error(`[FormalGameUI] Failed to load ${path}`, error);
      else sprite.spriteFrame = frame;
    });
    return node;
  }

  private createLabel(parent: Node, name: string, text: string, size: number, width: number, height: number, x: number, y: number, color: Color): Label {
    const node = new Node(name);
    node.layer = parent.layer;
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(width, height);
    parent.addChild(node);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = Math.ceil(size * 1.18);
    label.color = color;
    label.horizontalAlign = HorizontalTextAlignment.CENTER;
    label.verticalAlign = VerticalTextAlignment.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    return label;
  }
}
