//the animation frames of the tray's own browser window: foundry's ticker runs on the frames of the page, which stop while the page is hidden
export class WindowFrames {

	constructor(view, tick) {
		this.view = view;
		this.tick = tick;
		this.elapsedMS = 0;
		this._request = null;
		this._last = 0;
		this._frame = this._frame.bind(this);
	}

	get running() {
		return this._request !== null;
	}

	start() {
		if (this.running) return;
		this._last = performance.now();
		this._request = this.view.requestAnimationFrame(this._frame);
	}

	stop() {
		if (!this.running) return false;
		this.view.cancelAnimationFrame(this._request);
		this._request = null;
		return true;
	}

	//the next frame is asked before the tick, so a tick can stop the frames
	_frame() {
		const now = performance.now();
		this.elapsedMS = now - this._last;
		this._last = now;
		this._request = this.view.requestAnimationFrame(this._frame);
		this.tick();
	}
}
