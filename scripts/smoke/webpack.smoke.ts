import path from 'path';
import base from '../../webpack.config';

export default {
  ...base,
  entry: path.resolve(__dirname, 'entry.ts'),
  output: { path: path.resolve(__dirname, '../../dist-smoke'), filename: 'smoke.js', libraryTarget: 'commonjs', clean: true },
  devtool: false,
  optimization: { minimize: false },
  plugins: (base.plugins || []).filter((p: { constructor: { name: string } }) => p.constructor.name !== 'CopyPlugin'),
};
