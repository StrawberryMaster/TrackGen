function getAtcfShape(initials) {
    const i = initials.toUpperCase();

    if (["TY", "TD", "TS", "ST", "TC", "HU", "XX"].includes(i)) {
        return "circle";
    } else if (["SD", "SS"].includes(i)) {
        return "square";
    } else if (["EX", "MD", "IN", "DS", "LO", "WV", "ET", "DB"].includes(i)) {
        return "triangle";
    } else {
        console.error("Unknown ATCF initials: " + i);
    }
}

function parseAtcf(data) {
    const lines = data.split("\n");

    const parsed = [];
    lines.forEach(line => {
        if (line.trim() === '') {
            return;
        }

        const cols = line.split(",").map(column => column.trim());
        if (cols.length <= 10) {
            throw new Error("ATCF row has fewer than 11 columns");
        }

        const coordinate = (value) => {
            const match = value.match(/^(\d+)([NSEW])$/i);
            if (!match) throw new Error(`Invalid ATCF coordinate: ${value}`);
            return `${(Number(match[1]) / 10).toFixed(1)}${match[2].toUpperCase()}`;
        };
        const validTime = cols[2].match(/^(\d{4})(\d{2})(\d{2})(\d{2})$/);

        parsed.push(
            {
                name: cols[1],
                ...(validTime && {
                    date: `${validTime[1]}-${validTime[2]}-${validTime[3]}`,
                    time: `${validTime[4]}00`
                }),
                shape: getAtcfShape(cols[10]),
                category: speedToCat(Number(cols[8])),
                speed: Number(cols[8]),
                latitude: coordinate(cols[6]),
                longitude: coordinate(cols[7]),
                stage: cols[10].trim(),
            }
        )
    });

    if (!parsed.length) throw new Error("No ATCF track points were found");
    return parsed;
}
