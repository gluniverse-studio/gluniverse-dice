//an emitter shape for three.quarks where each new particle takes the next point of the queue
export class ParticleQueue {
    constructor() {
        this.type = "DiceSFXQueue";
        this.queue = [];
        this.system = null;
    }

    push(point) {
        this.queue.push(point);
        this.system.emissionState.waitEmiting += 1;
    }

    initialize(p) {
        const point = this.queue.shift();
        if (point) this.place(p, point);
        else p.age = p.life;
    }

    place(p, q) {
        p.position.copy(q);
        p.velocity.set(q.vx ?? 0, q.vy ?? 0, q.vz ?? 0);
        if (q.rotation !== undefined) p.rotation = q.rotation;
        if (q.life) p.life = q.life;
        if (q.scale) p.startSize.multiplyScalar(q.scale);
        p.size.copy(p.startSize);
        p.data = q;
    }

    update() {}

    clone() {
        return this;
    }
}
