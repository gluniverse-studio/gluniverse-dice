import { MathUtils } from 'three';
import { DiceSystem } from '../DiceSystem.js';

//from: { x, y } point of the area, direction: { x, y } in area units (see DiceScene.areaToWorld), strength: 1 is a usual throw
export class ThrowLaunch {

    static FORCES = { weak: 0.5, medium: 0.8, strong: 1.8 };

    //without a strength, a throw goes (random + 3) times the throwing force: 3.5 on average
    static SPEED = 3.5;

    //the speed grows with the distance of the drawn point from the middle, so without a floor a point near it gives a throw with almost no speed
    static MIN_STRENGTH = 0.4;

    static force(name) {
        return ThrowLaunch.FORCES[name] ?? ThrowLaunch.FORCES.medium;
    }

    static complete(launch, seed = null) {
        const [r1, r2, r3] = ThrowLaunch._draw(seed);
        const drawn = { x: r1 * 2 - 0.5, y: -(r2 * 2 - 0.5) };

        const from = ThrowLaunch._point(launch?.from);
        let direction = ThrowLaunch._point(launch?.direction);
        if (!direction && from)
            direction = { x: 0.5 - from.x, y: 0.5 - from.y };
        if (!direction?.x && !direction?.y)
            direction = drawn;
        const strength = Number.isFinite(launch?.strength) ? launch.strength : Math.max(ThrowLaunch.MIN_STRENGTH, (r3 + 3) * Math.hypot(drawn.x, drawn.y) / ThrowLaunch.SPEED);
        return { from, direction, strength };
    }

    //innerWidth and innerHeight are the roll area size divided by 1.94, so the direction aims at the same point of the area
    static velocity(launch, display, force) {
        const { x, y } = launch.direction;
        const speed = launch.strength * ThrowLaunch.SPEED * force / Math.hypot(x, y);
        return { x: x * display.innerWidth * speed, z: y * display.innerHeight * speed };
    }

    static fromVelocity(velocity, display) {
        const direction = { x: velocity.x / display.innerWidth, y: velocity.z / display.innerHeight };
        return { direction, strength: Math.hypot(direction.x, direction.y) / ThrowLaunch.SPEED };
    }

    //drawn evenly over all orientations (Shoemake)
    static randomPose() {
        const u1 = Math.random(), u2 = Math.random(), u3 = Math.random();
        const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
        return ThrowLaunch.axisAngle({ x: a * Math.sin(2 * Math.PI * u2), y: a * Math.cos(2 * Math.PI * u2), z: b * Math.sin(2 * Math.PI * u3), w: b * Math.cos(2 * Math.PI * u3) });
    }

    //the worker builds the rotation of a body from an axis and a fraction of a turn (a), not an angle
    static axisAngle(quaternion) {
        const sign = quaternion.w < 0 ? -1 : 1;
        const angle = 2 * Math.acos(Math.min(1, sign * quaternion.w));
        const s = Math.sin(angle / 2);
        if (s < 1e-6) return { x: 0, y: 0, z: 0, a: 0 };
        return { x: sign * quaternion.x / s, y: sign * quaternion.y / s, z: sign * quaternion.z / s, a: angle / (2 * Math.PI) };
    }

    static _draw(seed) {
        if (!seed)
            return [Math.random(), Math.random(), Math.random()];
        //three.js keeps one global state for this generator: fine as long as the draws stay synchronous
        return [MathUtils.seededRandom(DiceSystem.generateHash(String(seed))), MathUtils.seededRandom(), MathUtils.seededRandom()];
    }

    static _point(point) {
        return Number.isFinite(point?.x) && Number.isFinite(point?.y) ? { x: point.x, y: point.y } : null;
    }
}
