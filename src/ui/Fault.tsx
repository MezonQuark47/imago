import { Component, type ReactNode } from "react";
import { Empty } from "./bits.tsx";

interface State {
  at?: string;
  broken: boolean;
}

/** A page that breaks does not take the others with it. */
export class Fault extends Component<{ at: string; children: ReactNode }, State> {
  override state: State = { broken: false };

  static getDerivedStateFromError = () => ({ broken: true });
  static getDerivedStateFromProps = ({ at }: { at: string }, state: State) => (at === state.at ? null : { at, broken: false });

  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="page">
        <Empty title="Something broke on this page">
          <p>Your pieces and your coins are on the chain and not touched by this.</p>
          <button type="button" className="button quiet" onClick={() => window.location.reload()}>Load it again</button>
        </Empty>
      </div>
    );
  }
}
