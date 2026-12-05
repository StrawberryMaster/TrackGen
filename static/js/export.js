const SPEED_CONVERSION = {
    mph: 1.151,
    kph: 1.852,
    kt: 1
};

const SUCCESS_MESSAGES = {
    export: 'Data successfully exported',
    download: 'Storm data downloaded',
    import: 'Data successfully imported'
};

// for speed conversions
function convertSpeed(speed, fromUnit, toUnit = 'knots') {
    if (!speed || fromUnit === toUnit) return speed;

    if (toUnit === 'knots') {
        return Math.round(speed / SPEED_CONVERSION[fromUnit]);
    } else {
        return Math.round(speed * SPEED_CONVERSION[toUnit]);
    }
}

// to safely get the selected value
function getSelectedValue(element, attribute = 'data-selected') {
    return element?.getAttribute(attribute)?.replace('°', '') || '';
}

// ta-da! the main export function
function exportData() {
    try {
        const points = Array.from(document.querySelectorAll("#inputs .point"))
            .map(point => {
                const els = {
                    latInput: point.querySelector("input.latitude"),
                    lonInput: point.querySelector("input.longitude"),
                    speedInput: point.querySelector("input.speed"),
                    latSelect: point.querySelector("select.latitude"),
                    lonSelect: point.querySelector("select.longitude"),
                    speedSelect: point.querySelector("select.speed"),
                    stageElement: point.querySelector(".stage"),
                    nameElement: point.querySelector(".name"),
                    stormIdInput: point.querySelector("input.storm-id"),
                    dateInput: point.querySelector("input.date"),
                    timeInput: point.querySelector("input.time")
                };

                const speed = parseFloat(els.speedInput.value);
                const unit = getSelectedValue(els.speedSelect, 'data-selected');

                return {
                    name: els.nameElement.value?.trim(),
                    latitude: els.latInput.value + getSelectedValue(els.latSelect),
                    longitude: els.lonInput.value + getSelectedValue(els.lonSelect),
                    speed: convertSpeed(speed, unit),
                    stage: els.stageElement.value || els.stageElement.getAttribute("data-selected"),
                    stormId: els.stormIdInput.value.trim().toUpperCase(),
                    date: els.dateInput.value,
                    time: els.timeInput.value
                };
            });

        console.log(SUCCESS_MESSAGES.export, points);
        return points;
    } catch (error) {
        console.error('Zamn! Error exporting data:', error);
        throw new Error('Failed to export data. Please check the input values.');
    }
}

function getExportFile(format = 'json') {
    const data = exportData();
    if (!Array.isArray(data) || !data.length) {
        throw new Error('No valid data to export');
    }

    if (format === 'hurdat') {
        return {
            content: generateHURDATString(data),
            fileExtension: 'txt',
            mimeType: 'text/plain'
        };
    }

    const shouldCompress = document.querySelector("#compress-json")?.checked;
    return {
        content: JSON.stringify(data, null, shouldCompress ? 0 : 2),
        fileExtension: 'json',
        mimeType: 'application/json'
    };
}

// download the track data
async function downloadTrackData(format = 'json') {
    try {
        const stormName = document.querySelector(".name").value?.trim() || 'storm_data';
        const { content, fileExtension, mimeType } = getExportFile(format);

        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);

        try {
            const a = document.createElement("a");
            a.href = url;
            a.download = `${stormName}.${fileExtension}`;
            a.click();
            console.log(SUCCESS_MESSAGES.download);
        } finally {
            URL.revokeObjectURL(url);
        }
    } catch (error) {
        console.error('Zamn! Error downloading data:', error);
        alert(error instanceof Error ? error.message : 'Failed to download data. Please try again.');
    }
}

async function copyTextToClipboard(text) {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch (error) {
            console.warn('Clipboard API unavailable; trying the browser copy fallback', error);
        }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } finally {
        textarea.remove();
    }
    if (!copied) throw new Error('Clipboard access is unavailable');
}

async function copyTrackData(format = 'json') {
    try {
        const { content } = getExportFile(format);
        await copyTextToClipboard(content);
        alert('Track data copied to clipboard.');
    } catch (error) {
        console.error('Zamn! Error copying data:', error);
        alert(error instanceof Error ? error.message : 'Failed to copy data. Please check clipboard permissions and try again.');
    }
}

// normalize the imported data to a standard format
function normalizeImportData(data) {
    // new format - multiple tracks
    if (data && data.tracks && Array.isArray(data.tracks)) {
        return data.tracks;
    }
    // old format - single array
    else if (Array.isArray(data)) {
        return [data];
    }

    throw new Error('Invalid data format: expected an array or an object with a "tracks" property.');
}

function normalizeImportCoordinate(value, maximum, positiveDirection, negativeDirection) {
    const coordinate = String(value).trim().replace(/[°\s]/g, '');
    const match = coordinate.match(/^([+-]?\d+(?:\.\d+)?)([NSEW])?$/i);
    if (!match) throw new Error(`Invalid coordinate: ${value}`);

    const numericValue = Number(match[1]);
    const direction = match[2]?.toUpperCase() ||
        (numericValue < 0 ? negativeDirection : positiveDirection);
    if (![positiveDirection, negativeDirection].includes(direction)) {
        throw new Error(`Invalid coordinate direction: ${value}`);
    }

    const absoluteValue = Math.abs(numericValue);
    if (absoluteValue > maximum) throw new Error(`Coordinate is out of range: ${value}`);
    return `${absoluteValue}${direction}`;
}

function normalizeImportStage(stage) {
    const value = String(stage || '').trim().toLowerCase();
    if (value.includes('extra') || ['ex', 'et', 'lo', 'wv', 'db', 'ds', 'md', 'in'].includes(value)) {
        return 'Extratropical cyclone';
    }
    if (value.includes('sub') || ['sd', 'ss'].includes(value)) {
        return 'Subtropical cyclone';
    }
    return 'Tropical cyclone';
}

function normalizeImportDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';

    const date = /^\d{8}$/.test(raw)
        ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
        : raw;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error(`Invalid observation date: ${value}`);
    }

    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        throw new Error(`Invalid observation date: ${value}`);
    }
    return date;
}

function normalizeImportTime(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';

    const time = /^\d{4}$/.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2, 4)}` : raw;
    const match = time.match(/^(\d{2}):(\d{2})$/);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
        throw new Error(`Invalid observation time: ${value}`);
    }
    return time;
}

function normalizeTrackForImport(track) {
    if (!Array.isArray(track) || !track.length) {
        throw new Error('Invalid data: expected a non-empty track');
    }

    return track.map((point, index) => {
        if (!point || typeof point !== 'object') {
            throw new Error(`Invalid point ${index + 1}`);
        }
        const speed = Number(point.speed);
        if (!Number.isFinite(speed)) {
            throw new Error(`Invalid wind speed in point ${index + 1}`);
        }

        return {
            name: String(point.stormName || point.name || ''),
            stormId: String(point.stormId || '').trim().toUpperCase(),
            date: normalizeImportDate(point.date),
            time: normalizeImportTime(point.time),
            latitude: normalizeImportCoordinate(point.latitude, 90, 'N', 'S'),
            longitude: normalizeImportCoordinate(point.longitude, 180, 'E', 'W'),
            speed: speed === -999 ? 0 : Math.max(0, speed),
            stage: normalizeImportStage(point.stage)
        };
    });
}

function parseImportText(text, format) {
    if (!text.trim()) throw new Error('Paste data or choose a file to import.');

    if (format === 'json') {
        const tracks = normalizeImportData(JSON.parse(text));
        return tracks.map(normalizeTrackForImport);
    }

    const importParsers = {
        hurdat: parseHurdat,
        atcf: parseAtcf,
        ibtracs: parseIbtracs,
        rsmc: parseRsmc,
        storms: parseStorms
    };
    const parser = importParsers[format];
    if (!parser) throw new Error(`Unsupported file format: ${format}`);

    const parsedPoints = parser(text.trim());
    if (!Array.isArray(parsedPoints) || !parsedPoints.length) {
        throw new Error('No track points were found in the selected file.');
    }

    const tracksByName = new Map();
    parsedPoints.forEach(point => {
        const name = point.stormName || point.name || 'Imported track';
        const key = point.stormId ? `${point.stormId}:${name}` : name;
        if (!tracksByName.has(key)) tracksByName.set(key, []);
        tracksByName.get(key).push({ ...point, name });
    });
    return Array.from(tracksByName.values(), normalizeTrackForImport);
}

function importData() {
    const dialog = document.querySelector('#import-dialog');
    document.querySelector('#import-status').textContent = '';
    document.querySelector('#import-text').value = '';
    document.querySelector('#import-file').value = '';
    dialog.showModal();
}

document.querySelector('#import-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
        document.querySelector('#import-text').value = await file.text();
        const extension = file.name.split('.').pop()?.toLowerCase();
        const format = {
            json: 'json',
            hurdat: 'hurdat',
            atcf: 'atcf',
            ibtracs: 'ibtracs',
            rsmc: 'rsmc',
            storms: 'storms'
        }[extension];
        if (format) document.querySelector('#import-format').value = format;
        document.querySelector('#import-status').textContent = `Loaded ${file.name}.`;
    } catch (error) {
        document.querySelector('#import-status').textContent = `Could not read file: ${error.message}`;
    }
});

document.querySelector('#import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = document.querySelector('#import-status');
    try {
        const tracks = parseImportText(
            document.querySelector('#import-text').value,
            document.querySelector('#import-format').value
        );
        if (tracks.length === 1) {
            await importPoints(tracks[0]);
            console.log(SUCCESS_MESSAGES.import, tracks[0]);
        } else {
            showTrackSelector(tracks);
        }
        document.querySelector('#import-dialog').close();
    } catch (error) {
        console.error('Zamn! Error importing data:', error);
        status.textContent = `Import failed: ${error.message}`;
    }
});

document.querySelector('#cancel-import').addEventListener('click', () => {
    document.querySelector('#import-dialog').close();
});

function validateImportData(data) {
    if (!Array.isArray(data) || !data.length) {
        throw new Error('Invalid data: expected a non-empty array');
    }
    return true;
}

// show track selector when multiple tracks are found
function showTrackSelector(tracks) {
    const existingSelector = document.getElementById('track-selector-container');
    if (existingSelector) {
        existingSelector.remove();
    }

    // selector container
    const container = document.createElement('div');
    container.id = 'track-selector-container';
    container.style.cssText = 'background: color-mix(in srgb, #fff 90%, var(--background-1)); border-radius: .2rem; box-shadow: 0 0 10px rgba(0,0,0,0.3);' +
        'left: 50%; padding: 1rem; max-height: 80%; max-width: 80%; overflow-y: auto;' +
        'position: fixed; top: 50%; transform: translate(-50%, -50%); z-index: 1000;';

    // header
    const header = document.createElement('h3');
    header.textContent = 'Select track to import';
    header.style.fontWeight = 'normal';
    header.style.fontFamily = 'cursive';
    header.style.margin = '0 0 .75rem 0';
    container.appendChild(header);

    // track options
    tracks.forEach((track, index) => {
        const trackOption = document.createElement('div');
        trackOption.style.cssText = 'border: .1rem solid rgb(221, 221, 221); border: .1rem solid rgb(221, 221, 221); border-radius: .1rem; ' +
            'cursor: pointer; display: flex; font-family: cursive; justify-content: space-between; margin: .1rem 0; padding: .5rem; ';

        // track info
        const trackInfo = document.createElement('div');
        const trackName = track[0]?.name || `Track ${index + 1}`;
        const stormId = track[0]?.stormId;
        trackInfo.textContent = `${stormId ? `${stormId} — ` : ''}${trackName} (${track.length} points)`;
        trackOption.appendChild(trackInfo);

        // import button
        const importBtn = document.createElement('button');
        importBtn.textContent = 'Import';
        importBtn.style.cssText = 'background: #4CAF50; border: none; border-radius: .2rem;' +
            'color: #fff; cursor: pointer; padding: .1rem .4rem';
        importBtn.onclick = async (e) => {
            e.stopPropagation();
            container.remove();
            if (validateImportData(track)) {
                await importPoints(track);
                console.log(SUCCESS_MESSAGES.import, track);
            }
        };
        trackOption.appendChild(importBtn);

        container.appendChild(trackOption);
    });

    // close button
    const closeButton = document.createElement('button');
    closeButton.textContent = 'Cancel';
    closeButton.style.cssText = 'background: #f44336; border: none; border-radius: .1rem; ' +
        'cursor: pointer; margin-top: .5rem; padding: .5rem; width: 100%';
    closeButton.onclick = () => container.remove();
    container.appendChild(closeButton);

    document.body.appendChild(container);
}

// import the points into the form
async function importPoints(data) {
    const inputs = document.querySelector("#inputs");
    const template = document.querySelector(".point").cloneNode(true);
    const speedUnit = template.querySelector("select.speed").value || 'kph';
    inputs.replaceChildren();

    function populatePoint(pointData, pointElement) {
        // storm name
        pointElement.querySelector(".name").value = pointData.name;

        // latitude and longitude
        const latInput = pointElement.querySelector("input.latitude");
        const latSelect = pointElement.querySelector("select.latitude");
        const lat = pointData.latitude;
        latInput.value = lat.replace(/[NS]$/, '');
        latSelect.value = lat.endsWith('S') ? '°S' : '°N';
        latSelect.setAttribute("data-selected", latSelect.value);

        const lonInput = pointElement.querySelector("input.longitude");
        const lonSelect = pointElement.querySelector("select.longitude");
        const lon = pointData.longitude;
        lonInput.value = lon.replace(/[EW]$/, '');
        lonSelect.value = lon.endsWith('W') ? '°W' : '°E';
        lonSelect.setAttribute("data-selected", lonSelect.value);

        // storm speed
        const speedInput = pointElement.querySelector("input.speed");
        const speedSelect = pointElement.querySelector("select.speed");
        speedSelect.value = speedUnit;
        speedSelect.setAttribute("data-selected", speedUnit);
        speedInput.value = convertSpeed(pointData.speed, 'knots', speedUnit);

        // storm category
        const stageSelect = pointElement.querySelector(".stage");
        stageSelect.value = pointData.stage;
        stageSelect.setAttribute("data-selected", pointData.stage);
        pointElement.querySelector("input.storm-id").value = pointData.stormId || "";
        pointElement.querySelector("input.date").value = pointData.date || "";
        pointElement.querySelector("input.time").value = pointData.time || "";
    }

    const fragment = document.createDocumentFragment();
    for (const pointData of data) {
        const pointElement = template.cloneNode(true);
        populatePoint(pointData, pointElement);
        fragment.appendChild(pointElement);
    }
    inputs.appendChild(fragment);

    // scroll to the last point
    const lastPoint = inputs.lastElementChild;
    if (lastPoint) {
        lastPoint.scrollIntoView({ behavior: 'smooth' });
    }
    if (document.querySelector('#autosave')?.checked && typeof saveAutosaveData === 'function') {
        saveAutosaveData(collectInputData());
    }
}

document.querySelector("#export-data")?.addEventListener("click", () => {
    const options = document.querySelector("#export-options");
    options.classList.toggle("show");
});

document.querySelector("#export-standard")?.addEventListener("click", async () => {
    const options = document.querySelector("#export-options");
    options.classList.remove("show");
    await downloadTrackData('json');
});

document.querySelector("#export-hurdat")?.addEventListener("click", async () => {
    const options = document.querySelector("#export-options");
    options.classList.remove("show");
    await downloadTrackData('hurdat');
});

document.querySelector("#copy-standard")?.addEventListener("click", async () => {
    document.querySelector("#export-options").classList.remove("show");
    await copyTrackData('json');
});

document.querySelector("#copy-hurdat")?.addEventListener("click", async () => {
    document.querySelector("#export-options").classList.remove("show");
    await copyTrackData('hurdat');
});

document.querySelector("#import-data")?.addEventListener("click", importData);