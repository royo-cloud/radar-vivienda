#!/usr/bin/env node
import { principal } from '../src/cli/principal.js';

process.exitCode = await principal(process.argv.slice(2));
