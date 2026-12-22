# Unlisted

People-search sites post your home address, phone number and relatives for anyone who types in your name. Unlisted walks you through getting off them yourself, for free, starting with the opt-outs that cover the most sites.

Live at **https://prathammukewar.github.io/unlisted/**

It has:

- the removal list: 24 sites and brokers, ordered by reach, with the opt-out link, the exact steps, what each one asks for and which sister sites a single opt-out covers
- the bigger levers first: Google's Results about you, California's DROP, credit freezes, OptOutPrescreen and the Do Not Call Registry, plus DMAchoice, which costs $8 and is the one thing here that isn't free
- a tracker that remembers what you've done in your browser and tells you when to re-check, plus a calendar file with the reminders
- an email request you can fill in and copy, citing your state's privacy law when there is one
- a share card with your count on it and nothing else

Nothing you type leaves the page. Progress is stored in your browser's localStorage and nowhere else. Safari [deletes that after 7 days](https://webkit.org/tracking-prevention/) without a visit, so there's a progress link you can copy, and the calendar reminders carry the same link. It holds which sites you finished and when, after the `#`, which browsers don't send to the server.

## Sources and corrections

Every site, law and number in `js/data.js` has a `source`, the month it was checked and a confidence level. The page links to each one. Opt-out steps were last checked in September 2026.

These sites change their forms all the time. If a step is wrong or a link is dead, please [open an issue](https://github.com/prathammukewar/unlisted/issues/new) with what you saw. Corrections are very welcome.

## Run it locally

No build step and no dependencies.

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

Tests:

```sh
node test/test.mjs
```

## License

MIT. See [LICENSE](LICENSE).
