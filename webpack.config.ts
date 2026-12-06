import CopyPlugin from 'copy-webpack-plugin';
import dotenv from 'dotenv';
import path from 'path';
import sveltePreprocess from 'svelte-preprocess';
import TerserPlugin from 'terser-webpack-plugin';
import { Configuration, DefinePlugin, ProvidePlugin } from 'webpack';

import pack from './package.json';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const releaseVersion = pack.version;

const config: Configuration = {
  entry: './src/index.ts',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
    libraryTarget: 'commonjs',
    clean: true,
  },
  // `web` (not `node`): Obsidian on iOS/Android has no Node.js or Electron at runtime
  target: 'web',
  mode: isProduction ? 'production' : 'development',
  devtool: isProduction ? 'source-map' : 'inline-source-map',
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        loader: 'ts-loader',
        options: {
          transpileOnly: true,
        },
      },
      {
        test: /\.(svelte)$/,
        use: [
          {
            loader: 'svelte-loader',
            options: {
              preprocess: sveltePreprocess({}),
            },
          },
        ],
      },
      {
        test: /\.(svg|njk|html)$/,
        type: 'asset/source',
      },
    ],
  },
  optimization: {
    minimize: isProduction,
    minimizer: [
      new TerserPlugin({
        extractComments: false,
        minify: TerserPlugin.uglifyJsMinify,
        terserOptions: {},
      }),
    ],
  },
  plugins: [
    new CopyPlugin({
      patterns: [
        {
          from: './manifest.json',
          to: '.',
        },
        {
          from: './styles.css',
          to: '.',
        },
      ],
    }),
    // gray-matter and others use the Node global `Buffer`, which iOS doesn't have
    new ProvidePlugin({ Buffer: ['buffer', 'Buffer'] }),
    new DefinePlugin({
      PACKAGE_NAME: JSON.stringify(pack.name),
      VERSION: JSON.stringify(releaseVersion),
      PRODUCTION: JSON.stringify(isProduction),
    }),
  ],
  resolve: {
    alias: {
      svelte: path.resolve('node_modules', 'svelte'),
      '~': path.resolve(__dirname, 'src'),
    },
    extensions: ['.ts', '.tsx', '.js', '.svelte'],
    mainFields: ['svelte', 'browser', 'module', 'main'],
    // Node core modules must never be required at runtime on mobile
    fallback: {
      fs: false,
      path: false,
      util: false,
      stream: false,
      buffer: require.resolve('buffer/'),
      events: require.resolve('events/'),
    },
  },
  externals: {
    obsidian: 'commonjs2 obsidian',
  },
};

export default config;
