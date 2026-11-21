/** All shared compiler presets must distinguish null from a required string. */
const strictNullChecks: null extends string ? false : true = true;

export { strictNullChecks };
