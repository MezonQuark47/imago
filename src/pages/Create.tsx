import { useEffect, useState } from "react";
import { client } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { createAndMint, mint } from "../market/actions.ts";
import { wallFor } from "../market/colors.ts";
import { pathOf } from "../market/paths.ts";
import { MOST_PARTS, type Packed, pack } from "../market/picture.ts";
import { firstNamed } from "../market/queries.ts";
import { peek, useMarket } from "../market/store.ts";
import { tintOf } from "../market/tint.ts";
import { Button, Icon, useBusy, wallOf } from "../ui/bits.tsx";
import { Drop, dropped } from "../ui/Drop.tsx";
import { Choice, Field } from "../ui/fields.tsx";
import { panel } from "../ui/panels.ts";
import { usePlace } from "../ui/router.tsx";
import { coins, short } from "../ui/words.ts";

/** Measured on the test network, in AGLS at one gwei: a full part of a picture, a mint, and opening a collection. */
const COST = { part: 1_040_000_000n, mint: 60_000_000n, open: 320_000_000n };

export function Create() {
  const { state } = useMarket();
  const { address } = useWallet();
  const { go } = usePlace();
  const [file, setFile] = useState(dropped.get);
  const [parts, setParts] = useState<number>(MOST_PARTS);
  const [picture, setPicture] = useState<Packed>();
  const [wall, setWall] = useState<[string, string]>();
  const [problem, setProblem] = useState<string>();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [traits, setTraits] = useState([{ name: "", value: "" }]);
  const [target, setTarget] = useState("new");
  const [set, setSet] = useState({ name: "", about: "", royalty: 5 });
  const [gasPrice, setGasPrice] = useState(1_000_000_000n);
  const [busy, run] = useBusy();

  const mine = [...state.collections.values()].filter((c) => c.kind === "own" && c.artist === address && !c.folder);
  const into = mine.find((c) => c.address === target);

  useEffect(() => {
    document.title = "Create, Imago";
    dropped.set(undefined);
    client.getBlock().then(({ baseFeePerGas }) => baseFeePerGas && setGasPrice(baseFeePerGas), () => {});
  }, []);

  useEffect(() => {
    if (!file) return;
    let current = true;
    setProblem(undefined);
    void tintOf(file).then((tint) => current && tint && setWall(wallFor(tint)));
    pack(file, parts).then(
      (done) => (current ? setPicture((old) => { if (old) URL.revokeObjectURL(old.url); return done; }) : URL.revokeObjectURL(done.url)),
      () => current && setProblem("This file could not be read as a picture. Try a PNG, JPG, WebP, GIF or SVG."),
    );
    return () => {
      current = false;
    };
  }, [file, parts]);

  const cost = picture && ((COST.part * BigInt(picture.size)) / 24_575n + COST.mint + (into ? 0n : COST.open)) * gasPrice;
  const missing = !picture ? "Choose a picture first" : !name.trim() ? "Give it a name" : !into && !set.name.trim() ? "Name the collection" : undefined;

  const submit = async () => {
    const draft = {
      name: name.trim(), about: about.trim(), type: picture!.type, file: picture!.parts,
      traits: traits.map((t) => ({ name: t.name.trim(), value: t.value.trim() })).filter((t) => t.name && t.value),
    };
    const before = new Set(peek().collections.keys());
    const symbol = set.name.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "ART";
    const done = into
      ? await mint(into.address, draft, picture!.url)
      : await createAndMint({ name: set.name.trim(), symbol, about: set.about.trim(), royaltyBps: set.royalty * 100 }, draft, picture!.url);
    if (!done) return;
    const home = into ? peek().collections.get(into.address) : [...peek().collections.values()].find((c) => !before.has(c.address) && c.artist === address);
    if (home) go(`${pathOf(home)}/${home.pieces.size}`);
  };

  return (
    <div className="create">
      <div className="create-wall wall" style={wall && wallOf(wall)}>
        <div>
          <Drop picture={picture?.url} busy={file !== undefined && !picture && !problem} onFile={setFile} />
          {picture && (
            <aside className="label">
              <h2>{name.trim() || "Untitled"}</h2>
              <p>{address ? short(address) : "You"}, {new Date().getFullYear()}</p>
              {about.trim() && <p>{about}</p>}
              {traits.some((t) => t.value.trim()) && <ul>{traits.filter((t) => t.value.trim()).map((t, i) => <li key={i}>{t.name.trim() || "Trait"} <b>{t.value}</b></li>)}</ul>}
              <p>{into?.name ?? (set.name.trim() || "A new collection")}, no. {into ? into.pieces.size + 1 : 1}</p>
            </aside>
          )}
        </div>
      </div>
      <div className="create-form">
        <h1>Create</h1>
        <p className="lead">The picture itself goes on the chain. It stays there for as long as the chain does.</p>
        {problem && <p className="problem">{problem}</p>}
        <Field label="Name"><input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="About it"><textarea value={about} rows={3} maxLength={600} onChange={(event) => setAbout(event.target.value)} /></Field>
        <fieldset className="traits-edit">
          <legend>Traits</legend>
          {traits.map((trait, i) => (
            <div key={i}>
              <input aria-label="Trait" value={trait.name} maxLength={40} placeholder="Color" onChange={(event) => setTraits(traits.map((t, k) => (k === i ? { ...t, name: event.target.value } : t)))} />
              <input aria-label="Value" value={trait.value} maxLength={60} placeholder="Blue" onChange={(event) => setTraits(traits.map((t, k) => (k === i ? { ...t, value: event.target.value } : t)))} />
              <button type="button" className="icon-button" aria-label="Remove" onClick={() => setTraits(traits.length > 1 ? traits.filter((_, k) => k !== i) : [{ name: "", value: "" }])}><Icon name="close" /></button>
            </div>
          ))}
          {traits.length < 8 && <button type="button" className="text-button" onClick={() => setTraits([...traits, { name: "", value: "" }])}>Add another</button>}
        </fieldset>
        {mine.length > 0 && (
          <div className="field">
            <span>Collection</span>
            <Choice options={[["new", "A new one"], ...mine.map((c) => [c.address, c.name] as const)]} value={into?.address ?? "new"} onChange={setTarget} />
          </div>
        )}
        {!into && (
          <div className="new-set">
            <Field label="Name of the collection"><input value={set.name} maxLength={60} onChange={(event) => setSet({ ...set, name: event.target.value })} /></Field>
            {firstNamed(state, set.name) && <p className="problem">There already is a collection with this name. Yours would carry a note that says so.</p>}
            <Field label="What it is about"><input value={set.about} maxLength={300} onChange={(event) => setSet({ ...set, about: event.target.value })} /></Field>
            <div className="field">
              <span>Your share of every later sale</span>
              <Choice options={[[0, "None"], [2, "2%"], [5, "5%"], [10, "10%"]] as const} value={set.royalty as 5} onChange={(royalty) => setSet({ ...set, royalty })} />
            </div>
          </div>
        )}
        <div className="field">
          <span>Size of the picture</span>
          <Choice options={[[1, "Small, 24 KB"], [2, "Large, 48 KB"]] as const} value={parts as 2} onChange={setParts} />
          <small>{picture ? `${Math.ceil(picture.size / 1024)} KB${picture.wide ? `, ${picture.wide} pixels wide` : ", kept as it is"}` : "A larger one is sharper and costs more to store."}</small>
        </div>
        <footer>
          <p className="total"><span>Costs about</span> <strong>{cost ? coins(cost) : "0"} <i>AGLS</i></strong></p>
          <Button look="main" busy={busy} disabled={address !== undefined && missing !== undefined} onClick={() => (address ? run(submit) : panel.set("wallet"))}>{!address ? "Connect a wallet" : missing ?? "Mint it"}</Button>
        </footer>
      </div>
    </div>
  );
}
