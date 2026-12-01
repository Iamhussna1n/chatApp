const {
  default: BaseJSDOMEnvironment,
} = require("@jest/environment-jsdom-abstract");
const jsdom = require("jsdom");

// Select a maintained jsdom directly instead of Jest's older bundled version.
module.exports = class JSDOMEnvironment extends BaseJSDOMEnvironment {
  constructor(config, context) {
    super(config, context, jsdom);
  }
};
