import '@fontsource-variable/inter';
import '@fontsource-variable/geist-mono';
import './docs.css';

export const metadata = {
  title: { default: 'ModelHike documentation', template: '%s | ModelHike Docs' },
  description: 'Learn how to model, validate, and generate software with ModelHike.',
  icons: { icon: '/brand/modelhike-mark.svg' },
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
