import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from "react";

// Loaded only when it's switched on, so the classic board stays light.
const SpectacleBoard = lazy(() => import("./spectacle/SpectacleBoard"));

type Props = ComponentProps<typeof SpectacleBoard> & { fallback: ReactNode };

/** The 3D board, or the classic one while it loads and wherever it can't run. */
export function SpectacleOrClassic({ fallback, ...props }: Props) {
  return (
    <Boundary fallback={fallback}>
      <Suspense fallback={null}>
        <SpectacleBoard {...props} />
      </Suspense>
    </Boundary>
  );
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div>
        {this.props.fallback}
        <p role="status">The 3D board couldn’t start on this device, so here’s the classic one.</p>
      </div>
    );
  }
}
