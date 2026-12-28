/** The operation wizard's phase from a job's action state (useActionState). */
export const wizardPhase = ({ isLoading, isSuccess, isError }) => (isLoading ? 'running' : isSuccess ? 'success' : isError ? 'error' : 'input');
