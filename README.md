![Imago](docs/first-page.jpg)

# Imago

A market for NFTs on [Quip](https://quip.network)'s test network, Aglais. Fixed and falling prices, auctions, offers, works with one copy or with thousands, and a place to put up your own.

An imago is a butterfly on the day it is finished. Twenty-four of them open the market, and they are alive: they breathe, follow the pointer, and when you buy one it flies into your wallet.

Site: https://mezonquark47.github.io/imago/

## What you can do

- **Buy** one piece, or fill a cart and pay for everything in one transaction. If somebody else was faster with one of them, you get the rest and the change back.
- **Collect a copy** of a work that has several. Each copy has its own number and can be sold again.
- **Make an offer** on a piece, on any piece of a collection, on any copy of a work, or on any piece with a trait, such as every blue one. Change it in one step. Take it back whenever you want.
- **Sell** at a fixed price, at a price that falls, in an auction, or to one person only. Any of them can open later, on a day and at an hour you choose. A listed piece stays in your wallet. You see what is left after all shares before you sign.
- **Bid.** Somebody who is outbid gets the money back at once. A bid in the last ten minutes adds ten more.
- **Create.** The picture itself is written to the chain, up to 48 KB of it, and the token reads it from there. Make one, a fixed number, or as many as are wanted until a certain day.
- **Look around** by color, trait, price and collection. Every filter is in the address, so a view can be shared. A star keeps a piece for later.
- **Compare collections** by floor, change, offers, sales and owners, over a day, a week, a month or all time.
- **Hear what happened** while you were away: a sale, a higher bid, an offer, an auction you won. The bell works it out from the chain, so there is nothing to sign up for.
- **Be stopped before a mistake**: a price far under the floor or under what somebody already offers, an offer above the price, a collection that took the name of another one.
- **Put the swarm in order.** The whole collection hangs on one wall and flies to its places by number, price, color or kind of wing.
- **Look closer.** Scroll into a wing until single scales fill the screen.

| | |
|---|---|
| ![The swarm in the order of the rainbow](docs/swarm.jpg) | ![An eye on a peacock's wing, twelve times larger](docs/scales.jpg) |
| ![A piece](docs/piece.jpg) | ![Everything for sale, by color](docs/explore.jpg) |
| ![All fifty copies of a work, thirty of them collected](docs/copies.jpg) | ![A price on its way down](docs/falling.jpg) |
| ![All collections with their numbers](docs/collections.jpg) | ![How it works](docs/help.jpg) |

The pictures show the market on a computer of ours, with a month of made-up trading in it.

## The butterflies

There is no model file and no texture. Wings, veins, scales, hair and light are worked out in the browser with WebGL2, by the code in `src/butterfly`. The color of a morpho changes with the angle because its scales are lit the way thin layers are, and each scale has its own small slope. The pictures in `public/art` were painted by the same code.

- **Kaleidoscope**, 24 butterflies. A group of butterflies is called a kaleidoscope.
- **Under Glass**, 12 places on their wings, from so near that every scale can be counted.
- **Many of a Kind**, two butterflies that never come alone: fifty Painted Ladies, and as many of First Light as are collected in the first week of 2027.

## Contracts

Solidity 0.8.33 with OpenZeppelin 5.6, in `contracts/src`.

| Contract | What it does |
|---|---|
| `Market` | Listings, copies, offers and auctions, paid in AGLS. Pays royalties (ERC-2981) and a fee of 1%. |
| `Collection` | ERC-721 with the words and the picture on the chain, for single works and for copies. A minted work cannot be changed, and neither can the number of its copies. |
| `CollectionFactory` | Opens a collection for an artist in one transaction, together with its first work. |
| `CodeStorage` | Keeps a file as contract code, which is much cheaper than storage. |
| `MarketApproved` | Collections opened here need no approval before a sale. A holder can take that back. |

An offer for a trait names the tokens it is good for, one bit each. The market keeps only the hash of them, and whoever accepts hands them in again. A copy is minted in the moment somebody pays for it, by the collection itself, so there is nothing to give back when nobody comes.

The owner can change the fee, up to 5%, name another treasury and stop new trades. The owner cannot touch pieces or money, and while trading is stopped everybody can still take back what is theirs.

The contracts have been tested but not audited. The site explains all of this in plain words under [How it works](https://mezonquark47.github.io/imago/help).

## Run it on your computer

You need Node 22.18 or newer. No wallet, no coins, no Rust.

```sh
npm install
npm install --prefix contracts
npm run build --prefix contracts
npm run local
```

This starts a chain on your computer, plays a month of trading on it and opens the site at http://localhost:5211. The test wallet there already owns a few pieces.

```sh
npm test                       # the site, checked against the contracts
npm test --prefix contracts    # unit, fuzz and invariant tests
```

## Put it on Aglais

```sh
npm run deploy     # prints an address first; it needs about 5 AGLS from the faucet
npm run verify     # shows the source on the explorer
npm run build
```

`npm run deploy` makes a key in `.keys` on first use and writes the addresses to `src/chain/live.json`. If it stops halfway, start it again and it goes on from there. There is no server. The site reads everything from the network's explorer, which answers in every country. The node does not, so a wallet is given whichever of the two it can reach.

Anybody can mint here, so now and then something has to go. Its address in `src/market/hidden.ts` takes it out of every list and out of sight. Nothing on the chain changes, and whoever owns it can still get their piece and their money back.

## Folders

| | |
|---|---|
| `contracts` | Solidity and its tests |
| `src/butterfly` | The renderer |
| `src/chain` | Network, wallets, transactions |
| `src/market` | The state of the market, worked out from events |
| `src/ui`, `src/pages` | What you see |
| `scripts` | Local chain, deployment, page files |
| `art` | Paints the finished pictures |

## License

AGPL-3.0-or-later. Imago is not made by Quip or Postquant Labs.
