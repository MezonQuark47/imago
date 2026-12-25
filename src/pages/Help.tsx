import { type ReactNode, useEffect } from "react";
import { chain, deployment, explorer, FAUCET } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { useMarket } from "../market/store.ts";
import { SOURCE } from "../site.ts";
import { Icon, wallOf } from "../ui/bits.tsx";
import { panel } from "../ui/panels.ts";
import { Link } from "../ui/router.tsx";
import { cut } from "../ui/Swarm.tsx";

const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={to} target="_blank" rel="noreferrer">{children} <Icon name="out" /></a>;

export function Help() {
  const { state } = useMarket();
  const { address } = useWallet();
  useEffect(() => {
    document.title = "How it works, Imago";
  }, []);

  const steps: [no: number, title: string, text: string, next: ReactNode][] = [
    [6, "Get a wallet", "An extension in your browser that keeps your coins and signs for you. MetaMask, Rabby and OKX Wallet work here.", address ? <span>You have one</span> : <button type="button" onClick={() => panel.set("wallet")}>Connect it</button>],
    [18, "Take free coins", `${chain.name} is a test network, and its coins, AGLS, are given away. Ten at a time are plenty.`, <Out to={FAUCET}>To the faucet</Out>],
    [11, "Choose a piece", "Buy it at its price, name a price of your own, or bid in an auction. Your wallet shows the sum before you agree.", <Link to="/explore">See what is for sale</Link>],
    [1, "It is yours", "It flies into your wallet a few seconds later. Keep it, sell it or send it to somebody.", <Link to={address ? `/u/${address}` : "/create"}>{address ? "Your pieces" : "Or make one yourself"}</Link>],
  ];

  return (
    <>
      <header className="help-top wall" style={wallOf(["#e3efe9", "#a9cdbd"])}>
        <h1>How it works</h1>
        <ol>
          {steps.map(([no, title, text, next]) => (
            <li key={title}>
              <span className="cut" style={cut(no)} />
              <h2>{title}</h2>
              <p>{text}</p>
              <p className="help-next">{next}</p>
            </li>
          ))}
        </ol>
      </header>
      <div className="page help">
        <Part title="Four ways to sell">
          <div className="ways">
            <Way title="At a fixed price" text="Whoever pays it first has the piece."><path d="M0 60H216" /></Way>
            <Way title="At a falling price" text="It starts high and sinks every second, down to a price you choose. Waiting saves money, unless somebody else is faster."><path d="M0 20L160 98H216" /></Way>
            <Way title="In an auction" text="The clock starts with the first bid. A bid in the last ten minutes adds ten more, so nobody wins by a second."><path d="M0 98H54V76H96V58H150V32H184V20H216" /></Way>
            <Way title="For one person" text="Only the address you write down can buy it. Everybody else sees that it is set aside."><path d="M0 60H88M128 60H216" /><rect x="96" y="48" width="24" height="24" /></Way>
          </div>
          <p>Each of them can also open later, on a day and at an hour you choose. Until then everybody sees what is coming, and people can have it written into their calendar.</p>
        </Part>
        <Part title="One of many">
          <div className="in-line" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => <span key={i}><img src={`${import.meta.env.BASE_URL}art/many-of-a-kind/edition-1-cut.webp`} alt="" loading="lazy" /><small>#{i + 1}</small></span>)}
          </div>
          <p>An artist can sell several copies of a work. They look the same, but each has its own number, and its owner can sell it again alone.</p>
          <p>There is either a number of copies that is never passed or a day after which no more are made. It is written down on the first day, and nobody can change it later, not even the artist.</p>
        </Part>
        <Part title="Offers">
          <p>You can name your own price for one piece, for any piece of a collection, for any copy of a work or for any piece with a trait you like, for example any that is blue. The first owner who agrees gets the money, and you get the piece.</p>
          <p>An offer for a trait is good for the pieces that have it on the day you make it. If more are minted later, make a new one.</p>
        </Part>
        <Part title="Who holds what">
          <div className="holds">
            <Hold title="For sale at a price" text="It stays in your wallet until somebody buys it. Take it off sale whenever you want." yours={<Butterfly />} />
            <Hold title="In an auction" text="The market holds it, so that the winner is sure to get it. Without a bid you can cancel." theirs={<Butterfly />} />
            <Hold title="An offer or a bid" text="The market holds the money. An offer can be taken back at any time, and a bid comes back when somebody goes higher." theirs={<strong>1.5 <i>AGLS</i></strong>} />
          </div>
          <p>The market is a contract on the chain. Nobody can take something out of it that is not theirs, and that includes us.</p>
        </Part>
        <Part title="What it costs">
          <dl className="facts">
            <div><dt>Looking around</dt><dd>Nothing</dd></div>
            <div><dt>Buying, listing, bidding, offering</dt><dd>About 0.01 AGLS for the network each time</dd></div>
            <div><dt>Having sold something</dt><dd>{state.fee / 100}% for the market and up to 10% for the artist</dd></div>
            <div><dt>Putting up a picture of your own</dt><dd>Up to 3 AGLS for the network, because the picture itself is stored</dd></div>
            <div><dt>More copies of it</dt><dd>Nothing for you. Whoever collects one pays for making it</dd></div>
          </dl>
          <p>You see what is left for you before you sell. The fee that counts is the one from the day you listed it, even if it changes later, and it can never be more than 5%.</p>
        </Part>
        <Part title="If this site goes away">
          <p>Markets close. This one is only a window: every piece, price, offer and auction is written on the chain. The <Out to={SOURCE}>source</Out> is open, so anybody can put the same window up somewhere else and find everything where it was, in the same <Out to={explorer("address", deployment.market)}>contract</Out>. Pictures that were minted here are on the chain too. Only our own collections keep theirs with this site.</p>
        </Part>
        <Part title="Is it safe?">
          <p>The contracts have been tested in many ways, but no outside company has audited them. The owner of the market can change the fee, name who gets it and stop new trades. While trading is stopped you can still take back whatever is yours.</p>
          <p>A purchase, a sale and a gift cannot be undone. The small black mark behind a name says that a collection was opened by us. Everybody else can open one too, under any name, so look at who made it before you pay a lot.</p>
        </Part>
        <Part title="A network that starts over">
          <p>{chain.name} is there for trying things out. Now and then the people who run it begin again from zero, and then the pieces and the coins on it are gone. Do not keep anything here that you could not bear to lose.</p>
        </Part>
        <Part title="Something is wrong">
          <p>Stolen work, hateful pictures, something that does not work: <Out to={`${SOURCE}/issues`}>tell us</Out>. There is also a link for that on the page of every piece. We cannot delete anything from the chain, but we can stop showing it here.</p>
        </Part>
      </div>
    </>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section><h2>{title}</h2><div>{children}</div></section>;

const Way = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div>
    <svg viewBox="-12 0 240 118" aria-hidden>{children}</svg>
    <h3>{title}</h3>
    <p>{text}</p>
  </div>
);

const Butterfly = () => <span className="cut" style={cut(8)} />;

function Hold({ title, text, yours, theirs }: { title: string; text: string; yours?: ReactNode; theirs?: ReactNode }) {
  return (
    <div>
      <div className="hold" aria-hidden>
        <span>{yours}<small>Your wallet</small></span>
        <span className="hold-market">{theirs}<small>The market</small></span>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
