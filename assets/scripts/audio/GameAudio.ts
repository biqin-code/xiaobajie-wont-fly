import { _decorator, AudioClip, AudioSource, Component, Game, game, Node, resources } from 'cc';

const { ccclass } = _decorator;

type SoundName = 'bgm' | 'flap' | 'score' | 'hit' | 'gameOver' | 'uiClick';
type SfxName = Exclude<SoundName, 'bgm'>;

const SOUND_PATHS: Readonly<Record<SoundName, string>> = {
  bgm: 'audio/music/cloud_flight',
  flap: 'audio/sfx/flap',
  score: 'audio/sfx/score',
  hit: 'audio/sfx/hit',
  gameOver: 'audio/sfx/game_over',
  uiClick: 'audio/sfx/ui_click',
};

const SFX_NAMES: readonly SfxName[] = ['flap', 'score', 'hit', 'gameOver', 'uiClick'];
const EVENT_GAIN_DB: Readonly<Record<SfxName, number>> = { flap: -9, score: -3, hit: -4, gameOver: -3, uiClick: -6 };
function gain(db: number): number { return Math.pow(10, db / 20); }

/** One music voice and five reusable effect voices. No unbounded one-shots. */
@ccclass('GameAudio')
export class GameAudio extends Component {
  private readonly clips = new Map<SoundName, AudioClip>();
  private musicSource: AudioSource | null = null;
  private readonly sfxSources = new Map<SfxName, AudioSource>();
  private readonly lastPlayed = new Map<SfxName, number>();
  private shouldPlayMusic = false;
  private musicPaused = false;
  private backgrounded = false;
  private musicStartRequested = false;
  private musicEnabled = true;
  private sfxEnabled = true;

  protected override onLoad(): void {
    this.musicSource = this.createSource('Music', gain(-3 - 10), true);
    for (const name of SFX_NAMES) {
      this.sfxSources.set(name, this.createSource(`Sfx_${name}`, gain(-3 - 5 + EVENT_GAIN_DB[name]), false));
    }

    (Object.keys(SOUND_PATHS) as SoundName[]).forEach((name) => {
      resources.load(SOUND_PATHS[name], AudioClip, (error, clip) => {
        if (this.isValid === false) return;
        if (error || !clip) {
          console.warn(`[GameAudio] Failed to load ${name}.`, error);
          return;
        }
        this.clips.set(name, clip);
        if (name === 'bgm') this.syncMusic();
      });
    });
  }

  protected override onEnable(): void {
    game.on(Game.EVENT_HIDE, this.onHide, this);
    game.on(Game.EVENT_SHOW, this.onShow, this);
  }

  protected override onDisable(): void {
    game.off(Game.EVENT_HIDE, this.onHide, this);
    game.off(Game.EVENT_SHOW, this.onShow, this);
    this.stopBgm();
    this.stopEffects();
  }

  public setSoundSettings(music: boolean, sfx: boolean): void {
    this.musicEnabled = music;
    this.sfxEnabled = sfx;
    if (!sfx) this.stopEffects();
    this.syncMusic();
  }

  public playBgm(): void {
    this.shouldPlayMusic = true;
    this.musicPaused = false;
    this.syncMusic();
  }

  public pauseBgm(): void {
    this.musicPaused = true;
    this.syncMusic();
  }

  public resumeBgm(): void {
    this.musicPaused = false;
    this.syncMusic();
  }

  public stopBgm(): void {
    this.shouldPlayMusic = false;
    this.musicStartRequested = false;
    this.musicSource?.stop();
  }

  public resetForNewRun(): void {
    this.stopBgm();
    this.musicPaused = false;
    this.stopEffects();
    this.lastPlayed.clear();
  }

  public stopEffects(): void {
    for (const source of this.sfxSources.values()) source.stop();
  }

  public playFlap(): void { this.playSound('flap'); }
  public playScore(): void { this.playSound('score'); }
  public playHit(): void { this.stopEffects(); this.playSound('hit'); }
  public playGameOver(): void { this.playSound('gameOver'); }
  public playUiClick(): void { this.playSound('uiClick'); }

  private onHide(): void {
    this.backgrounded = true;
    this.stopEffects();
    this.syncMusic();
  }

  private onShow(): void {
    this.backgrounded = false;
    this.syncMusic();
  }

  private syncMusic(): void {
    const source = this.musicSource;
    if (!source) return;
    if (!this.shouldPlayMusic || !this.musicEnabled || this.musicPaused || this.backgrounded) {
      if (this.musicStartRequested || source.playing) source.pause();
      this.musicStartRequested = false;
      return;
    }
    const clip = this.clips.get('bgm');
    if (!clip || this.musicStartRequested) return;
    if (source.clip !== clip) source.clip = clip;
    this.musicStartRequested = true;
    source.play();
  }

  private playSound(name: SfxName): void {
    if (!this.sfxEnabled || this.backgrounded) return;
    const clip = this.clips.get(name);
    const source = this.sfxSources.get(name);
    const now = Date.now();
    const last = this.lastPlayed.get(name);
    if (!clip || !source || (last !== undefined && now - last < (name === 'flap' ? 80 : 50))) return;
    this.lastPlayed.set(name, now);
    source.stop();
    if (source.clip !== clip) source.clip = clip;
    source.play();
  }

  private createSource(name: string, volume: number, loop: boolean): AudioSource {
    const node = new Node(name);
    node.layer = this.node.layer;
    this.node.addChild(node);
    const source = node.addComponent(AudioSource);
    source.playOnAwake = false;
    source.loop = loop;
    source.volume = volume;
    return source;
  }
}
