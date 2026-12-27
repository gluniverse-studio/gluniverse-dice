import { BARRIERS_SCALE } from '../engine/SceneConstants.js';

//positions in the roll area, see DiceScene.areaToWorld
export class SpawnLayout {

	static COL_SPACING = 0.15 / (2 * BARRIERS_SCALE);
	static ROW_SPACING = 0.22 / (2 * BARRIERS_SCALE);
	static DIE_MARGIN = 0.10 / (2 * BARRIERS_SCALE);

	//spread: how many times the usual spacing of the center grid, for dice that are large in the area
	static computeSpawnPosition(index, totalCount, location = "center", spread = 1) {
		if (totalCount <= 0 || index < 0) return { x: 0.5, y: 0.5 };

		const corners = {
			topLeft:     { x: this.DIE_MARGIN,     y: this.DIE_MARGIN,     dx:  1, dy:  1 },
			topRight:    { x: 1 - this.DIE_MARGIN, y: this.DIE_MARGIN,     dx: -1, dy:  1 },
			bottomLeft:  { x: this.DIE_MARGIN,     y: 1 - this.DIE_MARGIN, dx:  1, dy: -1 },
			bottomRight: { x: 1 - this.DIE_MARGIN, y: 1 - this.DIE_MARGIN, dx: -1, dy: -1 }
		};

		const anchor = corners[location];
		if (!anchor) return this._centerPosition(index, totalCount, spread);

		return this._trianglePosition(index, anchor);
	}

	static _trianglePosition(index, anchor) {
		let row = 0;
		while ((row + 1) * (row + 2) / 2 <= index) row++;
		const col = index - row * (row + 1) / 2;

		return {
			x: anchor.x + anchor.dx * this.COL_SPACING * col,
			y: anchor.y + anchor.dy * this.ROW_SPACING * (row - col)
		};
	}

	static _centerPosition(index, totalCount, spread) {
		if (totalCount <= 0) return { x: 0.5, y: 0.5 };

		const cols = Math.ceil(Math.sqrt(totalCount));
		const rows = Math.ceil(totalCount / cols);

		const row = Math.floor(index / cols);
		const col = index % cols;
		const colSpacing = this.COL_SPACING * spread, rowSpacing = this.ROW_SPACING * spread;

		return {
			x: 0.5 - (cols - 1) * colSpacing / 2 + col * colSpacing,
			y: 0.5 + (rows - 1) * rowSpacing / 2 - row * rowSpacing
		};
	}
}
