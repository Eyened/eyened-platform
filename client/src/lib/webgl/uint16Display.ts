/**
 * Window in 0–1 for a 16-bit image. Drops half a percent of samples at each
 * end so a black border or a single saturated pixel does not flatten the rest.
 */
export function windowLevelForUint16(samples: Uint16Array): {
    min: number;
    max: number;
} {
    const hist = new Uint32Array(65536);
    for (let i = 0; i < samples.length; i++) hist[samples[i]]++;

    const tail = Math.floor(samples.length * 0.005);
    let lo = 0;
    let seen = 0;
    for (let v = 0; v < 65536; v++) {
        seen += hist[v];
        if (seen > tail) {
            lo = v;
            break;
        }
    }
    let hi = 65535;
    seen = 0;
    for (let v = 65535; v >= 0; v--) {
        seen += hist[v];
        if (seen > tail) {
            hi = v;
            break;
        }
    }
    if (hi <= lo) {
        // One code fills the image. Keep black and white at the ends, and
        // put any other flat value in the middle so it is not drawn black.
        const minCode = lo === 0 ? 0 : lo - 1;
        const maxCode = lo === 65535 ? 65535 : lo + 1;
        return { min: minCode / 65535, max: maxCode / 65535 };
    }

    return { min: lo / 65535, max: hi / 65535 };
}
