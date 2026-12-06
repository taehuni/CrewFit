import { useEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { createSystemBarController } from './nativeSystemBars.js';

const bars = registerPlugin('CrewFitSystemBars');
const controller = createSystemBarController(
  color => bars.setColor({ color }),
  () => console.warn('Android system bar appearance could not be updated.'),
);

export default function useNativeSystemBars(color) {
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || color == null) return;
    return controller.acquire(color);
  }, [color]);
}
