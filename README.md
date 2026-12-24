# Hiring Radar

Open jobs at crypto companies, read every hour from the companies' own job boards.

Live at https://fortunexbt.github.io/hiring-radar/

![The radar: crypto companies as echoes, nearer the more recently they posted, beside a rack of paper strips with the newest jobs](docs/radar.png)

## What it does

- Lists every opening on the public job boards of about 190 crypto companies, newest first, and links straight to the company. No sponsored places, no account.
- Filters by kind of work, kind of company, remote and free text, and sorts by pay where the company prints it. Every view and every company has its own address.
- Shows who is hiring now on a radar scope. Distance is how long ago a company last posted, direction is what it does, and a wider echo has more openings.
- Marks what is new since your last visit. That date stays in your browser.
- Has an [Atom feed](https://fortunexbt.github.io/hiring-radar/feeds/all.xml) for everything, for each of 12 kinds of work, and for the remote ones. Paste one into Feedly, Slack or Discord.
- Says what each company raised, when and from whom, where that is public.

It's free. If it finds you a job, you can [buy me a coffee](https://fortunexbt.com/support).

## Add a company

Open an issue, or add a line to `data/directory.tsv`: its name, site, kind, what it does, its board and why you know the board is theirs. A name match alone is wrong about half the time. The next hourly run picks it up.

## How it stays current

`.github/workflows/hourly.yml` runs every hour on GitHub's free runners, and each run books the next:

1. `scripts/read.mjs` reads every board in `data/directory.tsv`. It understands Ashby, Greenhouse, Lever, Workable, Recruitee, SmartRecruiters, Breezy, BambooHR, Rippling, Teamtailor and Personio (`src/engine/providers.ts`).
2. It compares them with `state.json`, which the last run published with the site. That's how it knows the hour a job appeared. There is no database.
3. It looks for new funding rounds in the headlines of Cointelegraph and TechCrunch. A headline that doesn't plainly say who raised how much is left out.
4. It runs the tests, prints every page and feed as plain files, and publishes them on GitHub Pages.

If more than 3 in 10 boards fail, the run stops and the site keeps the last good copy. A board that fails alone keeps its last openings for a week, with a note.

## The forecasts

On 23 December 2026 I sealed 806 forecasts about 62 of these companies: will it post an opening between 24 December and 22 January, and in which kind of work? `public/ledger/2026-12-23.json` holds all of them, and its SHA-256 is anchored in Bitcoin through [OpenTimestamps](https://opentimestamps.org). The hourly run scores them. The [track record](https://fortunexbt.github.io/hiring-radar/record/) shows the result, misses included, and your browser can check the seal.

Before sealing, the model's error was 16% lower than plain averages for any opening (95% interval -1% to 33%) and 9% lower by kind of work (-5% to 23%). Both intervals include zero, so I can't say yet that it beats the averages.

## Run it

You need Node 22.18 or newer, because the scripts import TypeScript directly.

```sh
npm install
node scripts/read.mjs   # reads the boards, about a minute
npm run dev
npm test
npm run build
```

The site ships no third-party code. Vite, TypeScript and Biome only build and check it.

## Sources

- Openings: the companies' public posting feeds. I keep the title, place, date, pay and link, and no descriptions or personal data.
- Whose board it is: `data/directory.tsv`, with a reason for each. Companies whose postings hardly mention crypto (under 15 in 100) are marked `no` and not listed.
- Rounds to June 2026: [Cryip crypto fundraising dataset](https://github.com/Cryip/crypto-fundraising-2026), CC0 1.0, commit `d2ebf93`.
- Many company sites and kinds: [DefiLlama](https://defillama.com)'s open list of projects.
- Type: [B612](https://github.com/polarsys/b612), kept in `src/fonts` with its SIL Open Font License.

## Known gaps

- Companies without a public board I can read are missing. So are some large ones that write their careers page themselves.
- "Remote" is what the company says, and may still mean one country.
- A company can republish an old opening, which then looks new.

MIT licensed.
