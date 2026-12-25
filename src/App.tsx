import { ViewTransition } from "react";
import { type Address, isAddress } from "viem";
import { useBuilt } from "./butterfly/stage.ts";
import { ActivityPage } from "./pages/Activity.tsx";
import { CollectionPage } from "./pages/CollectionPage.tsx";
import { Collections } from "./pages/Collections.tsx";
import { Create } from "./pages/Create.tsx";
import { Explore, NotThere } from "./pages/Explore.tsx";
import { Footer } from "./pages/Footer.tsx";
import { Help } from "./pages/Help.tsx";
import { Home } from "./pages/Home.tsx";
import { ItemPage } from "./pages/Item.tsx";
import { Profile } from "./pages/Profile.tsx";
import { CartSheet } from "./ui/CartSheet.tsx";
import { Header } from "./ui/Header.tsx";
import { Jobs } from "./ui/Jobs.tsx";
import { Fault } from "./ui/Fault.tsx";
import { NewsSheet } from "./ui/News.tsx";
import { Router, usePlace } from "./ui/router.tsx";
import { SearchSheet } from "./ui/SearchSheet.tsx";
import { Tips } from "./ui/Tips.tsx";
import { WalletSheet } from "./ui/WalletSheet.tsx";

export const App = () => <Router><Site /></Router>;

function Site() {
  const { place } = usePlace();
  const built = useBuilt();
  const [first, , third] = place.path.split("/").filter(Boolean);
  return (
    <>
      <Header />
      <main>
        {/* From piece to piece the wall stays and only the butterfly changes, so all of them count as one page. */}
        <ViewTransition key={first === "c" && third ? "item" : place.path} enter="page-in" exit="page-out" default="none">
          <div key={built}>
            <Fault at={place.path}><Page path={place.path} /></Fault>
            <Footer large={place.path === "/"} />
          </div>
        </ViewTransition>
      </main>
      <CartSheet />
      <NewsSheet />
      <SearchSheet />
      <WalletSheet />
      <Jobs />
      <Tips />
    </>
  );
}

function Page({ path }: { path: string }) {
  const [first, second, third] = path.split("/").filter(Boolean);
  if (!first) return <Home />;
  if (first === "explore") return <Explore />;
  if (first === "collections") return <Collections />;
  if (first === "activity") return <ActivityPage />;
  if (first === "create") return <Create />;
  if (first === "help") return <Help />;
  if (first === "c" && second && third) return <ItemPage slug={second} id={third} />;
  if (first === "c" && second) return <CollectionPage slug={second} />;
  if (first === "u" && second && isAddress(second, { strict: false })) return <Profile address={second.toLowerCase() as Address} />;
  return <NotThere title="There is no page at this address" />;
}
