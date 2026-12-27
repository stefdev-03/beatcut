import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, signal, viewChild } from '@angular/core';

interface FaqPart {
  readonly text: string;
  readonly bold?: boolean;
}

interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: readonly FaqPart[];
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'what-is-beatcut',
    question: 'What is beat!cut?',
    answer: [
      { text: 'beat!cut', bold: true },
      { text: ' turns the hardest part of an osu! beatmap into its own ' },
      { text: 'short practice map', bold: true },
      { text: ', right in your browser. Just import an ' },
      { text: '.osz', bold: true },
      { text: ' file, select the section you want to drill, optionally tweak the difficulty or speed, and download it as a new ' },
      { text: '.osz', bold: true },
      { text: '.' },
    ],
  },
  {
    id: 'overwrite-original',
    question: 'Will this overwrite my original beatmap in osu!?',
    answer: [
      { text: 'No.', bold: true },
      { text: ' The exported ' },
      { text: '.osz', bold: true },
      { text: ' imports into osu! alongside the original map without touching anything you already have. Each difficulty name automatically gets a ' },
      { text: 'Practice', bold: true },
      { text: ' tag with its time range (and speed rate if it isn\'t 1x) so it\'s easy to find in song select.' },
    ],
  },
  {
    id: 'privacy-storage',
    question: 'Are my files uploaded to a server? Where are imported maps stored?',
    answer: [
      { text: 'Everything runs locally on your device.', bold: true },
      { text: ' There is no server, no account, and no upload. Imported maps are saved in your browser\'s local database (' },
      { text: 'IndexedDB', bold: true },
      { text: ') until you delete them. They are local copies and don\'t sync across devices, so keep your original ' },
      { text: '.osz', bold: true },
      { text: ' files.' },
    ],
  },
  {
    id: 'supported-modes',
    question: 'Which osu! game modes are supported?',
    answer: [
      { text: 'beat!cut currently supports ' },
      { text: 'osu!standard', bold: true },
      { text: ' only. When you import an ' },
      { text: '.osz', bold: true },
      { text: ', every osu!standard difficulty in the set is loaded into your library.' },
    ],
  },
  {
    id: 'select-section',
    question: 'How do I select a section, and what if I cut mid-slider or mid-spinner?',
    answer: [
      { text: 'The timeline graph shows ' },
      { text: 'note density', bold: true },
      { text: ' across the song so hard parts stand out. Drag the handles or type exact start and end times, and set how much ' },
      { text: 'lead-in', bold: true },
      { text: ' music plays before the first note. If your selection starts or ends in the middle of a slider or spinner, it ' },
      { text: 'automatically expands', bold: true },
      { text: ' to keep that object whole.' },
    ],
  },
  {
    id: 'multiple-sections',
    question: 'Can I export multiple practice sections at once?',
    answer: [
      { text: 'You can export as many practice sections as you want.', bold: true },
      { text: ' Use the ' },
      { text: '+', bold: true },
      { text: ' or ' },
      { text: 'duplicate', bold: true },
      { text: ' buttons in the section switcher to add more difficulties, and use the dropdown or arrows to switch between them. Each one becomes its own difficulty in the exported ' },
      { text: '.osz', bold: true },
      { text: '. You can also use the ' },
      { text: 'lock buttons', bold: true },
      { text: ' on the section, difficulty settings, and speed panels to share the same timestamps, stats, or speed across every difficulty at once.' },
    ],
  },
  {
    id: 'preview-section',
    question: 'Can I preview my section before exporting?',
    answer: [
      { text: 'You can preview your section right in the editor.', bold: true },
      { text: ' Press play in the preview panel to hear the music and hitsounds while watching the notes on the playfield, just like in the osu! editor. The preview ' },
      { text: 'updates live', bold: true },
      { text: ' when you change lead-in, CS, AR, or speed, and you can hover over the music or hitsound icons to adjust their volumes.' },
    ],
  },
  {
    id: 'difficulty-and-speed',
    question: 'Can I change AR, CS, OD, HP, or playback speed?',
    answer: [
      { text: 'You can adjust ' },
      { text: 'AR, CS, OD, and HP', bold: true },
      { text: ' anywhere from 0 to 10 (with original values shown and a ' },
      { text: 'Reset to original', bold: true },
      { text: ' option), and change the speed from ' },
      { text: '0.1x to 2x', bold: true },
      { text: ' to slow a section down or overtrain it. The updated BPM, length, AR, and OD are shown before you export.' },
    ],
  },
  {
    id: 'exported-contents',
    question: 'What is included in the exported .osz, and will it stay in sync?',
    answer: [
      { text: 'The exported ' },
      { text: '.osz', bold: true },
      { text: ' contains your cut difficulty (or difficulties), the trimmed audio as ' },
      { text: 'WAV', bold: true },
      { text: ' file(s) (difficulties sharing the same time window and speed automatically reuse one audio file to save space), the background image, and any custom hitsounds. Storyboards, videos, and other difficulties are left out. ' },
      { text: 'Tempo and slider speed changes', bold: true },
      { text: ' from before the cut are carried over so the section stays in sync with the music.' },
    ],
  },
  {
    id: 'audio-offset',
    question: 'What if the audio feels slightly early or late in-game?',
    answer: [
      { text: 'Open ' },
      { text: 'Audio offset', bold: true },
      { text: ' in the export panel and nudge it by a few milliseconds, then re-export.' },
    ],
  },
  {
    id: 'mobile-support',
    question: 'Does beat!cut work on mobile?',
    answer: [
      { text: 'The whole app works on phones.', bold: true },
      { text: ' The file picker button replaces drag and drop, and the timeline handles can be moved by touch.' },
    ],
  },
];

@Component({
  selector: 'app-faq-page',
  template: `
    <video
      #bgVideo
      class="bg-video"
      src="video/videoloopbackground.mp4"
      autoplay
      loop
      muted
      playsinline
      [muted]="true"
      aria-hidden="true"
    ></video>

    <section class="faq-box" aria-labelledby="faq-heading">
      <!-- Not shown, but keeps a page heading for screen readers. -->
      <h1 id="faq-heading" class="sr-only">FAQ</h1>

      <div class="faq-list">
        @for (item of items; track item.id) {
          @let open = isOpen(item.id);
          <article class="faq-card" [class.open]="open">
            <h2 class="faq-question-heading">
              <button
                type="button"
                class="faq-trigger"
                [id]="'faq-btn-' + item.id"
                [attr.aria-expanded]="open"
                [attr.aria-controls]="'faq-panel-' + item.id"
                (click)="toggle(item.id)"
              >
                <span class="faq-question">{{ item.question }}</span>
                <span class="faq-icon" aria-hidden="true">
                  @if (open) {
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                      <line x1="6" y1="6" x2="18" y2="18" />
                      <line x1="18" y1="6" x2="6" y2="18" />
                    </svg>
                  } @else {
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                  }
                </span>
              </button>
            </h2>

            @if (open) {
              <div
                class="faq-answer"
                role="region"
                [id]="'faq-panel-' + item.id"
                [attr.aria-labelledby]="'faq-btn-' + item.id"
              >
                <p>
                  @for (part of item.answer; track $index) {
                    @if (part.bold) {
                      <strong>{{ part.text }}</strong>
                    } @else {
                      {{ part.text }}
                    }
                  }
                </p>
              </div>
            }
          </article>
        }
      </div>
    </section>
  `,
  styles: `
    .bg-video {
      position: fixed;
      inset: 0;
      z-index: -2;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.3;
      pointer-events: none;
    }
    @media (prefers-reduced-motion: reduce) {
      .bg-video { display: none; }
    }

    .faq-box {
      padding: 1.5rem;
      border: 2.5px solid rgb(255 52 147 / 0.45);
      border-radius: 12px;
      background: rgb(20 18 24 / 0.62);
      -webkit-backdrop-filter: blur(14px) saturate(1.2);
      backdrop-filter: blur(14px) saturate(1.2);
      box-shadow:
        0 16px 40px rgb(0 0 0 / 0.45),
        inset 0 1px 0 rgb(255 255 255 / 0.08);
    }

    .faq-list {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }

    .faq-card {
      border: 1px solid rgb(255 255 255 / 0.1);
      border-radius: 26px;
      background: #121212;
      transition: border-color 0.15s ease;
    }

    .faq-card.open {
      border-color: rgb(255 52 147 / 0.45);
    }

    .faq-question-heading {
      margin: 0;
      font-size: 1rem;
      line-height: 1.4;
    }

    .faq-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      width: 100%;
      min-height: 0;
      padding: 0.9rem 0.9rem 0.9rem 1.5rem;
      border: 0;
      border-radius: 26px;
      background: transparent;
      color: #fff;
      font-size: 1.05rem;
      font-weight: 700;
      text-align: left;
      text-shadow: none;
      cursor: pointer;
    }

    .faq-trigger:hover {
      border-color: transparent;
    }

    .faq-question {
      color: #fff;
      text-shadow: none;
    }

    .faq-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 50%;
      background: rgb(255 255 255 / 0.1);
      color: #fff;
      transition: background-color 0.15s ease;
    }

    .faq-trigger:hover .faq-icon {
      background: rgb(255 255 255 / 0.18);
    }

    .faq-card.open .faq-icon {
      background: rgb(255 52 147 / 0.22);
    }

    .faq-card.open .faq-trigger:hover .faq-icon {
      background: rgb(255 52 147 / 0.32);
    }

    .faq-answer {
      padding: 0 1.5rem 1.25rem;
      color: #fff;
      text-shadow: none;
    }

    .faq-answer p {
      margin: 0;
      max-width: 52rem;
      color: #fff;
      font-size: 0.975rem;
      font-weight: 400;
      line-height: 1.65;
      text-shadow: none;
    }

    .faq-answer strong {
      color: #fff;
      font-weight: 700;
      text-shadow: none;
    }

    @media (max-width: 600px) {
      .faq-box {
        padding: 1rem;
      }

      .faq-trigger {
        padding: 0.8rem 0.8rem 0.8rem 1.15rem;
        font-size: 0.975rem;
      }

      .faq-icon {
        width: 2.25rem;
        height: 2.25rem;
      }

      .faq-answer {
        padding: 0 1.15rem 1.1rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FaqPageComponent {
  private readonly bgVideo = viewChild.required<ElementRef<HTMLVideoElement>>('bgVideo');

  constructor() {
    afterNextRender(() => {
      const video = this.bgVideo().nativeElement;
      video.muted = true;
      void video.play?.()?.catch(() => undefined);
    });
  }

  protected readonly items = FAQ_ITEMS;
  protected readonly openIds = signal<ReadonlySet<string>>(new Set([FAQ_ITEMS[0].id]));

  protected isOpen(id: string): boolean {
    return this.openIds().has(id);
  }

  protected toggle(id: string): void {
    this.openIds.update((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }
}
