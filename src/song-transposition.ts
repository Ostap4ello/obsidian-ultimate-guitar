const SHARP_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NATURAL_PITCH: Record<string, number> = {
    A: 9,
    B: 11,
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
};

export function transposeChord(chord: string, semitones: number, originalKey?: string): string {
    if (!Number.isInteger(semitones) || semitones === 0 || !chord.trim()) return chord;

    const slashIndex = chord.indexOf("/");
    const bassPart = slashIndex < 0 ? undefined : chord.slice(slashIndex + 1);
    const bassNote = bassPart ? parseNote(bassPart) : undefined;
    const hasSlashBass = bassNote !== undefined;
    const chordPart = hasSlashBass && slashIndex >= 0 ? chord.slice(0, slashIndex) : chord;
    const chordNote = parseNote(chordPart);
    if (!chordNote) return chord;

    const prefersFlats = /[A-G]b/.test(originalKey ?? "") || /[A-G]b/.test(chord);
    const transposedRoot = transposeNote(chordNote, semitones, prefersFlats);
    if (!hasSlashBass || !bassNote) return `${transposedRoot}${chordNote.suffix}`;

    return `${transposedRoot}${chordNote.suffix}/${transposeNote(
        bassNote,
        semitones,
        prefersFlats,
    )}${bassNote.suffix}`;
}

interface ParsedNote {
    letter: string;
    accidental: string;
    suffix: string;
}

function parseNote(value: string): ParsedNote | undefined {
    const match = /^([A-G])([#b]?)(.*)$/.exec(value);
    if (!match) return undefined;
    return { letter: match[1], accidental: match[2], suffix: match[3] };
}

function transposeNote(note: ParsedNote, semitones: number, preferFlats: boolean): string {
    const accidental = note.accidental === "#" ? 1 : note.accidental === "b" ? -1 : 0;
    const pitch = (((NATURAL_PITCH[note.letter] + accidental + semitones) % 12) + 12) % 12;
    return (preferFlats ? FLAT_NOTES : SHARP_NOTES)[pitch];
}
