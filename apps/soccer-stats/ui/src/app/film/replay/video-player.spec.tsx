import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import type { ComponentProps } from 'react';

import { fakeVideo } from './testing/fake-video';
import { VideoPlayer } from './video-player';
import type { VideoPlayerHandle } from './video-player';

describe('VideoPlayer', () => {
  let video: ReturnType<typeof fakeVideo>;
  const onFrame = vi.fn();
  const onPlayingChange = vi.fn();
  const onBroken = vi.fn();
  const view = (props: Partial<ComponentProps<typeof VideoPlayer>> = {}) => (
    <VideoPlayer
      src="/video.mp4?a"
      fps={30}
      onFrame={onFrame}
      onPlayingChange={onPlayingChange}
      onBroken={onBroken}
      {...props}
    />
  );
  const show = (props?: Partial<ComponentProps<typeof VideoPlayer>>) => {
    const shown = render(view(props));
    video.hasLoaded();
    return shown;
  };
  const button = (name: string | RegExp) =>
    screen.getByRole('button', { name });
  const press = (key: string, on: Element = document.body) =>
    fireEvent.keyDown(on, { key });
  const time = () => video.element().currentTime;

  beforeEach(() => {
    vi.resetAllMocks();
    video = fakeVideo();
  });
  afterEach(() => video.remove());

  it('plays and pauses by button, by space and by a touch', () => {
    show();
    fireEvent.click(button('Play'));
    expect(onPlayingChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(button('Pause'));
    expect(onPlayingChange).toHaveBeenLastCalledWith(false);
    press(' ');
    expect(button('Pause')).toBeTruthy();
    fireEvent.click(video.element());
    expect(button('Play')).toBeTruthy();
  });

  it('leaves space to a control that is in focus', () => {
    show();
    press(' ', button('Play'));
    expect(onPlayingChange).not.toHaveBeenCalled();
  });

  it('takes the keys also after the slider was used', () => {
    show();
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '10' } });
    press('ArrowRight', slider);
    expect(time()).toBeCloseTo(10 + 1.5 / 30);
    press(' ', slider);
    expect(onPlayingChange).toHaveBeenLastCalledWith(true);
  });

  it('takes the arrows also after a box was ticked, and leaves it space', () => {
    show();
    const box = document.createElement('input');
    box.type = 'checkbox';
    document.body.append(box);
    press('ArrowRight', box);
    press(' ', box);
    box.type = 'text';
    press('ArrowRight', box);
    box.remove();
    expect(time()).toBeCloseTo(1.5 / 30);
    expect(onPlayingChange).not.toHaveBeenCalled();
  });

  it('shows at once where it jumps to', () => {
    video.remove();
    video = fakeVideo({ duration: 4000, isQuick: false });
    show();
    video.hasLoaded();
    const slider = screen.getByRole<HTMLInputElement>('slider');
    fireEvent.change(slider, { target: { value: '1865' } });
    expect(slider.value).toBe('1865');
    expect(screen.getByText('31:05 / 66:40')).toBeTruthy();
    expect(onFrame).not.toHaveBeenCalled();
  });

  it('leaves a key alone that something else has used', () => {
    show();
    const own = (event: Event) => event.preventDefault();
    document.body.addEventListener('keydown', own);
    press(' ');
    press('ArrowRight');
    document.body.removeEventListener('keydown', own);
    expect(onPlayingChange).not.toHaveBeenCalled();
    expect(time()).toBe(0);
  });

  it('goes a frame with the arrows when paused, and 5 s when playing', () => {
    show();
    video.show(10);
    press('ArrowRight');
    expect(Math.floor(time() * 30)).toBe(301);
    press('ArrowLeft');
    expect(Math.floor(time() * 30)).toBe(300);
    press(' ');
    press('ArrowRight');
    expect(time()).toBeCloseTo(15, 1);
    press('ArrowLeft');
    expect(time()).toBeCloseTo(10, 1);
  });

  it('has buttons for the same, and stays within the film', () => {
    show();
    fireEvent.click(button('5 seconds back'));
    expect(time()).toBe(0);
    fireEvent.click(button('One frame back'));
    expect(time()).toBe(0);
    fireEvent.click(button('One frame forward'));
    expect(Math.floor(time() * 30)).toBe(1);
    fireEvent.click(button('5 seconds forward'));
    expect(time()).toBeCloseTo(5, 1);
    video.show(299);
    fireEvent.click(button('5 seconds forward'));
    expect(time()).toBeLessThan(300);
    expect(time()).toBeGreaterThan(299.9);
  });

  it('plays at four speeds', () => {
    show();
    for (const [name, rate] of [
      ['¼', 0.25],
      ['½', 0.5],
      ['2', 2],
      ['1', 1],
    ] as const) {
      fireEvent.click(button(`Speed ${name}`));
      expect(video.element().playbackRate).toBe(rate);
      expect(button(`Speed ${name}`).getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('says the time in words, and jumps with the slider', () => {
    video.remove();
    video = fakeVideo({ duration: 4000 });
    show();
    video.show(1865);
    const slider = screen.getByRole('slider');
    expect(slider.getAttribute('aria-valuetext')).toBe('31 minutes 5 seconds');
    expect(screen.getByText('31:05 / 66:40')).toBeTruthy();
    fireEvent.change(slider, { target: { value: '61' } });
    expect(time()).toBe(61);
    expect(slider.getAttribute('aria-valuetext')).toBe('1 minute 1 second');
  });

  it('tells which frame is on the screen', () => {
    show();
    video.show(10 - 0.0001); // times in a film are not exact
    expect(onFrame).toHaveBeenLastCalledWith(300);
    video.show(10.0334);
    expect(onFrame).toHaveBeenLastCalledWith(301);
  });

  it('does so without the callback for frames too', () => {
    video.remove();
    video = fakeVideo({ hasFrameCallback: false });
    let next: FrameRequestCallback = () => undefined;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      next = callback;
      return 1;
    });
    show();
    fireEvent.click(button('One frame forward'));
    expect(onFrame).toHaveBeenLastCalledWith(1);
    fireEvent.click(button('Play'));
    video.show(2.05);
    act(() => next(0));
    expect(onFrame).toHaveBeenLastCalledWith(61);
    vi.restoreAllMocks();
  });

  describe('when its link changes', () => {
    it('goes on with the old one while that works', () => {
      const { rerender } = show();
      rerender(view({ src: '/video.mp4?b' }));
      expect(video.element().getAttribute('src')).toBe('/video.mp4?a');
    });

    it.each([true, false])(
      'after an error goes on from the same place (playing: %s)',
      (wasPlaying) => {
        const { rerender } = show();
        video.show(42);
        if (wasPlaying) fireEvent.click(button('Play'));
        video.breaks();
        expect(onBroken).toHaveBeenCalledTimes(1);

        rerender(view({ src: '/video.mp4?b' }));
        expect(video.element().getAttribute('src')).toBe('/video.mp4?b');
        video.startsAnew();
        video.hasLoaded();
        expect(time()).toBe(42);
        expect(video.element().paused).toBe(!wasPlaying);
        expect(onBroken).toHaveBeenCalledTimes(1);
      },
    );

    it('uses a newer link that it already has', () => {
      const { rerender } = show();
      rerender(view({ src: '/video.mp4?b' }));
      video.breaks();
      expect(video.element().getAttribute('src')).toBe('/video.mp4?b');
      expect(onBroken).not.toHaveBeenCalled();
    });

    it('can be told to try again', () => {
      show();
      video.show(42);
      video.breaks();
      expect(screen.getByRole('alert').textContent).toMatch('can’t be loaded');
      fireEvent.click(button('Try again'));
      expect(onBroken).toHaveBeenCalledTimes(2);
      expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
      video.startsAnew();
      video.hasLoaded();
      expect(time()).toBe(42);
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('neither plays nor jumps when it may not, but can later', () => {
    let isFree = false;
    const mayMove = vi.fn<(go: () => void) => boolean>(() => isFree);
    show({ mayMove });
    press(' ');
    fireEvent.click(button('Play'));
    expect(onPlayingChange).not.toHaveBeenCalled();
    fireEvent.click(button('5 seconds forward'));
    press('ArrowRight');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '61' } });
    expect(time()).toBe(0);

    isFree = true;
    act(() => mayMove.mock.lastCall?.[0]());
    expect(time()).toBe(61);
    act(() => mayMove.mock.calls[0][0]());
    expect(onPlayingChange).toHaveBeenLastCalledWith(true);
  });

  it('can be told what to do', () => {
    const ref = createRef<VideoPlayerHandle>();
    show({ ref });
    act(() => ref.current?.seek(20));
    expect(time()).toBe(20);
    act(() => ref.current?.play());
    expect(onPlayingChange).toHaveBeenLastCalledWith(true);
    act(() => ref.current?.pause());
    expect(onPlayingChange).toHaveBeenLastCalledWith(false);
  });
});
