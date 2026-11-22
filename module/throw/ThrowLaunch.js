import { MathUtils } from 'three';
import { DiceSystem } from '../DiceSystem.js';

//from: { x, y } point of the area, direction: { x, y } in area units (see DiceScene.areaToWorld), strength: 1 is a usual throw
export class ThrowLaunch {

    static FORCES = { weak: 0.5, medium: 0.8, strong: 1.8 };

    //a throw with a random strength gets (random + 3) times the throwing force, 3.5 on average
    static SPEED = 3.5;

    static force(name) {
        return ThrowLaunch.FORCES[name] ?? ThrowLaunch.FORCES.medium;
    }

    static complete(launch, seed = null) {
        const [r1, r2, r3] = ThrowLaunch._draw(seed);
        //mostly from the lower left towards the upper right
        const drawn = { x: r1 * 2 - 0.5, y: -(r2 * 2 - 0.5) };

        const from = ThrowLaunch._point(launch?.from);
        let direction = ThrowLaunch._point(launch?.direction);
        if (!direction && from)
            direction = { x: 0.5 - from.x, y: 0.5 - from.y };
        if (!direction?.x && !direction?.y)
            direction = drawn;
        const strength = Number.isFinite(launch?.strength) ? launch.strength : (r3 + 3) * Math.hypot(drawn.x, drawn.y) / ThrowLaunch.SPEED;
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
