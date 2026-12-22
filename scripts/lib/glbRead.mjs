// A minimal reader of the model files for the tests (the contract is written down in tools/blender/lib/glb.py).
// The game has its own reader; this one only needs what the checks look at.

/** Parses a .glb buffer into node name -> { extras, primitives: { part: { attributes, positions, ao, indices } } }. */
export function readGlb(data) {
    if (data.toString("latin1", 0, 4) !== "glTF" || data.readUInt32LE(8) !== data.length) throw new Error("not a complete GLB file");
    const jsonLength = data.readUInt32LE(12);
    const json = JSON.parse(data.toString("utf8", 20, 20 + jsonLength));
    const binary = 28 + jsonLength;
    const read = (index, size, method) => {
        const accessor = json.accessors[index];
        const view = json.bufferViews[accessor.bufferView];
        const components = accessor.type === "VEC3" ? 3 : 1;
        const stride = view.byteStride ?? components * size;
        const out = new Array(accessor.count * components);
        for (let i = 0; i < accessor.count; i += 1) {
            for (let c = 0; c < components; c += 1) out[i * components + c] = data[method](binary + view.byteOffset + i * stride + c * size);
        }
        return out;
    };
    const nodes = new Map();
    for (const node of json.nodes) {
        const primitives = {};
        for (const primitive of json.meshes[node.mesh].primitives) {
            const { POSITION, NORMAL, COLOR_0 } = primitive.attributes;
            primitives[primitive.extras.part] = {
                attributes: {
                    POSITION: json.accessors[POSITION],
                    NORMAL: json.accessors[NORMAL],
                    COLOR_0: json.accessors[COLOR_0],
                },
                positions: read(POSITION, 2, "readInt16LE").map((value) => value * node.scale[0]),
                ao: read(COLOR_0, 1, "readUInt8").map((value) => value / 255),
                indices: read(primitive.indices, 2, "readUInt16LE"),
            };
        }
        nodes.set(node.name, { extras: node.extras, primitives });
    }
    return { json, nodes };
}

/** Triangles of one node, all parts together. */
export function triangleCount(node) {
    return Object.values(node.primitives).reduce((sum, { indices }) => sum + indices.length / 3, 0);
}

/** [min, max] per axis of the node's vertices, optionally of some parts and filtered by `keep(x, y, z)`. */
export function nodeBounds(node, parts = Object.keys(node.primitives), keep = () => true) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const part of parts) {
        const { positions } = node.primitives[part];
        for (let i = 0; i < positions.length; i += 3) {
            if (!keep(positions[i], positions[i + 1], positions[i + 2])) continue;
            for (let axis = 0; axis < 3; axis += 1) {
                min[axis] = Math.min(min[axis], positions[i + axis]);
                max[axis] = Math.max(max[axis], positions[i + axis]);
            }
        }
    }
    return [min, max];
}
