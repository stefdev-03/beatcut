/**
 * Small hand-written `.osu` files for unit tests.
 * They are made up for testing, not copied from real maps.
 */

/**
 * osu!standard, constant tempo: 120 BPM (500 ms per beat), SliderMultiplier 1.4.
 *
 * Expected object end times:
 * - circle   1000 -> 1000
 * - slider   1500, length 140, 2 slides: 140 / (1.4 * 100 * 1) * 500 * 2 = 1000 ms -> 2500
 * - spinner  4000 -> 5000
 * - circle  12000 -> 12000
 */
export const CONSTANT_TEMPO_OSU = `osu file format v14

[General]
AudioFilename: audio.mp3
AudioLeadIn: 0
PreviewTime: 5000
Mode: 0

[Editor]
Bookmarks: 1000,6000

[Metadata]
Title:Test Song
TitleUnicode:Test Song
Artist:Test Artist
ArtistUnicode:Test Artist
Creator:Tester
Version:Hard
Source:
Tags:test fixture
BeatmapID:123
BeatmapSetID:45

[Difficulty]
HPDrainRate:5
CircleSize:4
OverallDifficulty:8
ApproachRate:9
SliderMultiplier:1.4
SliderTickRate:1

[Events]
//Background and Video events
0,0,"bg.jpg",0,0
Video,500,"video.mp4"
//Break Periods
2,6000,11000

[TimingPoints]
1000,500,4,2,0,60,1,0

[HitObjects]
256,192,1000,5,0,0:0:0:0:
100,100,1500,2,0,L|240:100,2,140
256,192,4000,12,0,5000,0:0:0:0:
256,192,12000,5,0,0:0:0:0:
`;

/**
 * osu!standard with tempo and slider-speed (SV) changes.
 *
 * Timing:
 * - 1000: red, 500 ms/beat (120 BPM), 4/4
 * - 3000: green, SV x2 (beatLength -50), kiai on
 * - 6000: red, 400 ms/beat (150 BPM), 3/4  -> SV resets to x1
 * - 9000: red, 300 ms/beat (200 BPM)
 * - 9000: green at the same time as the red, SV x0.5 (beatLength -200)
 *
 * Expected slider end times (SliderMultiplier 1.4, so 140 px = one beat at SV x1):
 * - 2000: SV1, beat 500, 1 slide           -> 2000 + 500        = 2500
 * - 4000: SV2, beat 500, 1 slide           -> 4000 + 250        = 4250
 * - 7000: SV1 (reset), beat 400, 2 slides  -> 7000 + 400 * 2    = 7800
 * - 9500: SV0.5, beat 300, 1 slide         -> 9500 + 300 * 2    = 10100
 */
export const VARIABLE_TIMING_OSU = `osu file format v14

[General]
AudioFilename: song.ogg
PreviewTime: -1
Mode: 0

[Metadata]
Title:Changes
Artist:Fixture
Creator:Tester
Version:Insane
BeatmapID:0
BeatmapSetID:-1

[Difficulty]
HPDrainRate:6
CircleSize:4
OverallDifficulty:9
ApproachRate:9.3
SliderMultiplier:1.4
SliderTickRate:1

[TimingPoints]
1000,500,4,2,0,60,1,0
3000,-50,4,2,0,60,0,1
6000,400,3,2,0,60,1,0
9000,300,4,2,0,60,1,0
9000,-200,4,2,0,60,0,0

[HitObjects]
100,100,2000,6,0,L|240:100,1,140
100,100,4000,2,0,L|240:100,1,140
100,100,7000,2,0,L|240:100,2,140
100,100,9500,2,0,L|240:100,1,140
256,192,11000,1,0,0:0:0:0:
`;

/** A non-standard difficulty (mania), only used to check that it is filtered out. */
export const NON_STANDARD_OSU = `osu file format v14

[General]
AudioFilename: audio.mp3
Mode: 3

[Metadata]
Title:Test Song
Artist:Test Artist
Creator:Tester
Version:4K

[Difficulty]
CircleSize:4
SliderMultiplier:1.4

[TimingPoints]
1000,500,4,2,0,60,1,0

[HitObjects]
64,192,1000,1,0,0:0:0:0:
`;

export const textBytes = (text: string): Uint8Array => new TextEncoder().encode(text);
