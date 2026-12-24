import { useEffect } from "react";
import { explorer, FAUCET } from "../chain/config.ts";
import { dismiss, type Job, type Step, useJobs } from "../chain/send.ts";
import { Icon, useSecond } from "./bits.tsx";

const SAYS: Record<Step, string> = {
  checking: "Checking",
  asking: "Confirm it in your wallet",
  sent: "On its way",
  done: "Done",
  failed: "It did not work",
  cancelled: "Cancelled",
};
const PARTS: Record<Step, number> = { checking: 1, asking: 2, sent: 3, done: 4, failed: 4, cancelled: 4 };

/** The transactions of this visit, in the corner, from the question in the wallet to the result. */
export const Jobs = () => <ol className="jobs" aria-live="polite">{useJobs().map((job) => <Toast key={job.id} job={job} />)}</ol>;

function Toast({ job }: { job: Job }) {
  const { step } = job;
  const over = step === "done" || step === "failed" || step === "cancelled";
  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(() => dismiss(job.id), step === "failed" ? 14_000 : 6_000);
    return () => clearTimeout(timer);
  }, [over, step, job.id]);
  return (
    <li className={`job ${step}`}>
      {job.image && <img src={job.image} alt="" />}
      <div>
        <strong>{step === "done" ? job.done : job.title}</strong>
        <span>{job.problem ?? SAYS[step]}{step === "sent" && <Since since={job.since} />}</span>
        {(job.hash || job.needsMoney) && (
          <p>
            {job.hash && <a href={explorer("tx", job.hash)} target="_blank" rel="noreferrer">See it on the explorer</a>}
            {job.needsMoney && <a href={FAUCET} target="_blank" rel="noreferrer">Get free AGLS</a>}
          </p>
        )}
      </div>
      {over && <button type="button" className="icon-button" aria-label="Close" onClick={() => dismiss(job.id)}><Icon name="close" /></button>}
      <span className="job-parts" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} className={n <= PARTS[step] ? "on" : ""} />)}</span>
    </li>
  );
}

const Since = ({ since }: { since: number }) => <>, {Math.max(0, useSecond() - Math.floor(since / 1000))} s</>;
