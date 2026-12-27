import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// These schemas are the build-time safety net for content edited via Pages CMS
// (.pages.yml must stay in sync with them — a malformed entry fails the build
// loudly instead of silently breaking the site).

// Naive datetimes from the CMS are Brisbane wall-clock time (no DST in QLD);
// never let the build machine's timezone interpret them.
const brisbaneDate = z.union([z.string(), z.date()]).transform((v) => {
  if (v instanceof Date) return v;
  const s = v.trim();
  return new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}+10:00`);
});

// The CMS may emit a bare YAML date, which the parser turns into a Date; keep
// everything in this calendar as plain ISO strings so no timezone can intrude.
const isoDay = z.union([z.string(), z.date()]).transform((v) =>
  v instanceof Date ? v.toISOString().slice(0, 10) : v.trim(),
);

const calendarOverrides = defineCollection({
  loader: glob({ pattern: '**/*.{yml,yaml}', base: './src/content/calendar' }),
  schema: z.object({
    overrides: z
      .array(
        z.object({
          key: z.string(),
          date: isoDay.optional(),
          endDate: isoDay.optional(),
          source: z.string(),
          recordedOn: isoDay.optional(),
        }),
      )
      .default([]),
  }),
});

const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      start: brisbaneDate,
      end: brisbaneDate.optional(),
      location: z.string(),
      image: image().optional(),
      imageAlt: z.string().optional(),
    }),
});

const announcements = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/announcements' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      date: z.coerce.date(),
      expires: z.coerce.date().optional(),
      image: image().optional(),
      imageAlt: z.string().optional(),
    }),
});

const pageFields = ({ image }: { image: () => z.ZodTypeAny }) => ({
  title: z.string(),
  intro: z.string(),
  heroImage: image().optional(),
  heroImageAlt: z.string().optional(),
  sections: z
    .array(
      z.object({
        heading: z.string(),
        text: z.string(),
        image: image().optional(),
        imageAlt: z.string().optional(),
        imageCaption: z.string().optional(),
        imageSide: z.enum(['left', 'right']).default('right'),
        // photo = framed 3:2 crop; emblem = smaller, uncropped, no frame
        imageStyle: z.enum(['photo', 'emblem']).default('photo'),
      }),
    )
    .default([]),
});

const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: ({ image }) => z.object(pageFields({ image })),
});

// Future non-menu pages created by editors; each renders at /<file-name>/
const extraPages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/extra-pages' }),
  schema: ({ image }) => z.object(pageFields({ image })),
});

// The Community Centre page carries its own hire settings alongside the content
const centre = defineCollection({
  loader: glob({ pattern: 'centre.md', base: './src/content/centre' }),
  schema: ({ image }) =>
    z.object({
      ...pageFields({ image }),
      hireHeading: z.string().default('Hire the Centre'),
      hireCalendarNote: z.string().default(''),
      hireIntro: z.string(),
      // Link target for "Please read our Centre Hire Policy" on the hire form
      hirePolicyUrl: z.string().default(''),
      // Two rate scales, each with its own heading, blurb and list of rates
      hireRatesHeading: z.string().default('Hire rates'),
      hireRatesDescription: z.string().default(''),
      hireRates: z.array(z.string()).default([]),
      hireRatesCommercialHeading: z.string().default(''),
      hireRatesCommercialDescription: z.string().default(''),
      hireRatesCommercial: z.array(z.string()).default([]),
    }),
});

const gallery = defineCollection({
  loader: glob({ pattern: 'gallery.yml', base: './src/content/gallery' }),
  schema: ({ image }) =>
    z.object({
      photos: z.array(z.object({ image: image(), caption: z.string() })).default([]),
    }),
});

const homepage = defineCollection({
  loader: glob({ pattern: 'home.yml', base: './src/content/homepage' }),
  schema: z.object({
    heroTitle: z.string(),
    heroIntro: z.string(),
    heroButtonEvents: z.string().default('Upcoming events'),
    heroButtonBelieve: z.string().default('What we believe'),
    eventsHeading: z.string().default('Upcoming events'),
    eventsEmptyText: z.string().default('Nothing scheduled right now — check back soon.'),
    announcementsHeading: z.string().default('News & announcements'),
    announcementsEmptyText: z.string().default('No announcements at the moment.'),
    venueHeading: z.string().default('Looking for a venue?'),
    venueText: z.string().default(''),
    venueButton: z.string().default('Community Centre'),
  }),
});

const settings = defineCollection({
  loader: glob({ pattern: '**/*.{yml,yaml}', base: './src/content/settings' }),
  schema: z.object({
    siteName: z.string(),
    tagline: z.string(),
    contactEmail: z.string().email(),
    bookingEmail: z.string().email(),
    phone: z.string().optional(),
    address: z.string(),
    facebook: z.string().url().or(z.literal('')).optional(),
    footer: z.object({
      text: z.string(),
      acknowledgement: z.string(),
      links: z.array(z.object({ name: z.string(), url: z.string() })).default([]),
    }),
    // Non-empty = pre-launch gate active (casual deterrent, not security)
    sitePassword: z.string().default(''),
    // Non-empty = the calendar is not yet public; clear it once the Assembly
    // approves. Like sitePassword this is a casual deterrent, not access
    // control — this repository is public, so treat the code as visible.
    // The administrator code is deliberately NOT here: it lives in the
    // ADMIN_CODE Worker secret and is checked server-side.
    calendarAccessCode: z.string().default(''),
    /*
     * Whether the calendar is announced on the site.
     *
     * Off, the page still answers at its address — this is not access control,
     * and nothing private is behind it in any case, since a reader who has not
     * signed in sees only Holy Days and public holidays. What it withholds is
     * an invitation to something the Assembly has not yet approved.
     *
     * One switch with three consequences: the header link, the robots
     * instruction on the page, and whether it appears in the sitemap. Kept
     * together so none can be turned on while another is forgotten.
     */
    showCalendarLink: z.boolean().default(false),
  }),
});

export const collections = {
  events,
  calendarOverrides,
  announcements,
  pages,
  extraPages,
  centre,
  gallery,
  settings,
  homepage,
};
