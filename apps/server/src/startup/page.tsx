import { BrandLogo } from "./brand-logo";
import { startupContent } from "./content";

/** Static, accessible startup content; live status is owned by startup-client.ts. */
export const StartupPage = () => (
    <div className="startup-shell">
        <header className="startup-brand">
            <span className="sr-only">Stash</span>
            <BrandLogo className="startup-logo" />
            <span className="startup-eyebrow">
                A little preparation. A fresh start.
            </span>
        </header>

        <main className="startup-card" aria-labelledby="startup-title">
            <div className="startup-status" aria-hidden="true">
                <span className="startup-pulse" />
                Getting ready
            </div>
            <h1 id="startup-title">{startupContent.title}</h1>
            <p className="startup-description">{startupContent.description}</p>

            <div className="startup-meter">
                <div className="startup-progress-heading">
                    <span>Startup progress</span>
                    <span id="percent">0%</span>
                </div>
                <progress
                    id="progress"
                    value={0}
                    max={100}
                    aria-label="Startup progress"
                />
                <div className="startup-timing">
                    <span id="estimate">Estimating time remaining…</span>
                    <span id="elapsed">0s elapsed</span>
                </div>
            </div>

            <ol className="startup-tasks" aria-label="Startup tasks">
                {startupContent.tasks.map((task) => (
                    <li
                        key={task.id}
                        id={`task-${task.id}`}
                        data-status="pending"
                    >
                        <span className="mark" aria-hidden="true" />
                        <div className="startup-task-copy">
                            <span>{task.label}</span>
                            <small>Waiting</small>
                        </div>
                    </li>
                ))}
            </ol>

            <p className="startup-note">{startupContent.note}</p>
            <p id="connection" role="status" aria-live="polite" />
            <p
                id="announcement"
                className="sr-only"
                role="status"
                aria-live="polite"
            />
            <noscript>
                <p className="startup-noscript">
                    JavaScript is disabled. Refresh this page to check whether
                    Stash is ready.
                </p>
            </noscript>
        </main>

        <footer className="startup-footer">{startupContent.footer}</footer>
    </div>
);
