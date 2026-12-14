import { _decorator, Component, director } from 'cc';

const { ccclass } = _decorator;

/** Enters the playable scene after the engine and startup bundles are ready. */
@ccclass('BootLoader')
export class BootLoader extends Component {
  protected override start(): void {
    director.loadScene('Game', (error) => {
      if (error) console.error('[BootLoader] Failed to load Game.scene:', error);
    });
  }
}
