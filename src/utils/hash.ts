import fletcher16 from 'fletcher';

export const hash = (value: string): string => {
  return fletcher16(new TextEncoder().encode(value.toLowerCase())).toString();
};
