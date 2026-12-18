const paths = {
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  filter: 'M4 7h16M7 12h10M10 17h4',
  alert: 'M12 4L2.8 19.5h18.4L12 4zM12 10v4.5M12 17.2v.1',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.800l-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
};

export function Icon({ name, filled = false }: { name: keyof typeof paths; filled?: boolean }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
