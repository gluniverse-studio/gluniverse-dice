export class TurnInertia {

	//the speed falls to about a third in this time, in ms
	static TIME_CONSTANT = 325;
	//the speed of a drag is the one of its last moves, over about this time in ms
	static SMOOTHING = 40;
	//under this speed in px per ms the dice rest
	static REST_SPEED = 0.02;
	//a pointer held still this long before the release, in ms, lets go of dice that do not move
	static PAUSE = 80;
	//in px per ms. With a drag speed of 0.01 radian per px a flick turns the dice one and a half turns at most
	static TOP_SPEED = 2.9;

	constructor() {
		this._still = matchMedia("(prefers-reduced-motion: reduce)");
		this.spinning = false;
		this._speedX = 0;
		this._speedY = 0;
		this._moved = null;
		this._stepped = 0;
	}

	//now is the time of the pointer event, not the time it is handled. Moves that waited behind a long frame are handled one after the other
	drag(dx, dy, now = performance.now()) {
		if (this._moved === null) {
			this._moved = now;
			return;
		}
		const time = Math.max(now - this._moved, 1);
		this._moved = now;
		const weight = 1 - Math.exp(-time / TurnInertia.SMOOTHING);
		this._speedX += (dx / time - this._speedX) * weight;
		this._speedY += (dy / time - this._speedY) * weight;
	}

	release(now = performance.now()) {
		const moving = this._moved !== null && now - this._moved < TurnInertia.PAUSE;
		this._moved = null;
		const speed = Math.hypot(this._speedX, this._speedY);
		if (!moving || speed < TurnInertia.REST_SPEED || this._still.matches) return this.stop();
		const scale = Math.min(1, TurnInertia.TOP_SPEED / speed);
		this._speedX *= scale;
		this._speedY *= scale;
		this._stepped = now;
		return this.spinning = true;
	}

	//the decay is integrated, so a long frame cannot turn the dice further than the whole spin
	step(now = performance.now()) {
		const decay = Math.exp(-Math.max(now - this._stepped, 0) / TurnInertia.TIME_CONSTANT);
		this._stepped = now;
		const turn = { dx: this._speedX * TurnInertia.TIME_CONSTANT * (1 - decay), dy: this._speedY * TurnInertia.TIME_CONSTANT * (1 - decay) };
		this._speedX *= decay;
		this._speedY *= decay;
		if (Math.hypot(this._speedX, this._speedY) < TurnInertia.REST_SPEED) this.stop();
		return turn;
	}

	stop() {
		this._speedX = this._speedY = 0;
		this._moved = null;
		return this.spinning = false;
	}
}
