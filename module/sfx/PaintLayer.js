import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh } from 'three';

//flat shapes drawn on the board in one mesh, the positions are in die widths
export class PaintLayer {
    constructor(group, material, count, order) {
        this.geometry = new BufferGeometry();
        this.xyz = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
        this.rgba = new BufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
        this.geometry.setAttribute("position", this.xyz);
        this.geometry.setAttribute("color", this.rgba);
        this.mesh = new Mesh(this.geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = order;
        group.add(this.mesh);
        this.n = 0;
    }

    push(p, y, c, a) {
        this.xyz.setXYZ(this.n, p[0], y, p[1]);
        this.rgba.setXYZW(this.n++, c[0], c[1], c[2], a);
    }

    tri(p, q, r, y, color, a, b = a, c = a) {
        if (this.n + 3 > this.xyz.count) return;
        this.push(p, y, color, a);
        this.push(q, y, color, b);
        this.push(r, y, color, c);
    }

    stroke(p, q, y, w, color, alpha, tail = w, end = alpha) {
        const dx = q[0] - p[0], dz = q[1] - p[1];
        const d = 0.5 / (Math.sqrt(dx * dx + dz * dz) || 1);
        const x = dz * d, z = -dx * d;
        const a = [p[0] + x * w, p[1] + z * w], b = [p[0] - x * w, p[1] - z * w];
        const c = [q[0] + x * tail, q[1] + z * tail], e = [q[0] - x * tail, q[1] - z * tail];
        this.tri(a, b, c, y, color, alpha, alpha, end);
        this.tri(b, c, e, y, color, alpha, end, end);
    }

    spot(p, y, radius, color, alpha, edge = 0, sides = 12) {
        if (radius <= 0 || alpha < 0.002) return;
        let q = [p[0] + radius, p[1]];
        for (let i = 1; i <= sides; i++) {
            const r = [p[0] + radius * Math.cos(2 * Math.PI * i / sides), p[1] + radius * Math.sin(2 * Math.PI * i / sides)];
            this.tri(p, q, r, y, color, alpha, edge, edge);
            q = r;
        }
    }

    flush() {
        this.mesh.visible = this.n > 0;
        this.geometry.setDrawRange(0, this.n);
        for (const attr of [this.xyz, this.rgba]) {
            attr.clearUpdateRanges();
            attr.addUpdateRange(0, this.n * attr.itemSize);
            attr.needsUpdate = true;
        }
        this.n = 0;
    }
}
