import { useEffectOnce } from '../util/util-main.ts';
import Grid from '../Grid.tsx';
import { useGridStore } from '../GridStore.tsx';

// Subpage of Schema.
export default function Content2() {
  const { gridPlaneDto, load } = useGridStore();

  // The server redirects to the Sign In page if the user isn't signed in (or the session expired).
  useEffectOnce(() => {
    void load('content2');
  }, [load]);

  return (
    <div>
      <h1>Content2</h1>
      {/* One grid per Design2 row. */}
      {gridPlaneDto.grids?.map((_, index) => <Grid key={index} path={[index]} />)}
    </div>
  );
}
