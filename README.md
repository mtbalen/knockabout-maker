# Knockabout

Make a game this afternoon. Put Things on a Stage, say in plain words what happens when they meet, press Play.

**[Open the maker](https://mtbalen.github.io/knockabout-maker/)** or play a game made with it: [Keep Them Honest](https://mtbalen.github.io/knockabout-maker/games/keep-them-honest.html) (American football), [The Ninth Loaf](https://mtbalen.github.io/knockabout-maker/games/the-ninth-loaf.html) (a short story), [Six Loose Bolts](https://mtbalen.github.io/knockabout-maker/games/six-loose-bolts.html) (a shooter). They are 9 to 19 MB each.

Knockabout is a 2D game maker for people who do not program. It runs in a web browser, with nothing to install and no account. It follows the tradition of the event-based game makers of the 1990s, and is an original work: its own name, look, words, code, games and file format.

## What is in it

- **A Stage** for games seen from the side, from above, or isometric.
- **A Rulebook** in sentences: _When Crab touches Star, do remove Star, then add 1 to Score._ Type what you mean, and it offers the rule.
- **Play** at once, beside your rules, and ask why a rule did not fire.
- **A library** of pictures, sounds and music, a drawing tool and a sound maker.
- **Sharing** as one HTML file that plays in a browser.
- **Games to play and take apart**, all made of the same rules you use.

Your projects stay in your own browser, and can be saved as files.

## Run it

You need Node 26.15.1 or a later 26.

```
npm ci
npm run dev -w @knockabout/editor
```

`npm run check` and `npm test` check the code. [docs/contributing.md](docs/contributing.md) says how the parts fit together.

## How it was made

Code, games and most of the pictures were made with AI, directed by a person. Automated tests run in the engines of Chrome, Firefox and Safari. It has had little testing by people on real phones and older computers, so reports are welcome.

For making games, use Chrome, Edge or Safari for now: Firefox can lose your last change if the tab is closed suddenly. Browsers can delete what they store, so save a file of anything you want to keep.

## Licence

The code is under the [MIT licence](LICENSE). Pictures, sounds and music are CC0 and the fonts are under the SIL Open Font License; the sources are recorded with the files.
