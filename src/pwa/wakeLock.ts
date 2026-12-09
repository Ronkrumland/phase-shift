export type WakeLockStatus = 'active' | 'inactive' | 'unsupported';

export class WakeLockManager {
  private sentinel: WakeLockSentinel | null = null;
  private enabled = false;
  private onStatusChange?: (status: WakeLockStatus) => void;

  constructor(onStatusChange?: (status: WakeLockStatus) => void) {
    this.onStatusChange = onStatusChange;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  }

  getStatus(): WakeLockStatus {
    if (!this.isSupported()) return 'unsupported';
    return this.sentinel && !this.sentinel.released ? 'active' : 'inactive';
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    if (!this.isSupported()) {
      this.onStatusChange?.('unsupported');
      return;
    }

    if (enabled) {
      await this.acquire();
    } else {
      await this.release();
    }
  }

  private async acquire(): Promise<void> {
    if (!this.enabled || !this.isSupported() || document.visibilityState !== 'visible') {
      return;
    }
    if (this.sentinel && !this.sentinel.released) {
      this.onStatusChange?.('active');
      return;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      this.sentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
        }
        this.onStatusChange?.(this.getStatus());
      });
      this.onStatusChange?.('active');
    } catch {
      // Browser may reject if battery saver is active or tab lacks focus.
      this.onStatusChange?.('inactive');
    }
  }

  private async release(): Promise<void> {
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch {
        // Ignore already-released errors.
      }
      this.sentinel = null;
    }
    this.onStatusChange?.(this.getStatus());
  }

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'visible' && this.enabled) {
      void this.acquire();
    }
  };

  dispose(): void {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    void this.release();
  }
}
